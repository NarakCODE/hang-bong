import { randomBytes } from "node:crypto"

import { and, desc, eq, gt, isNull, ne, sql } from "drizzle-orm"

import { ERROR_CODES, type StoreRole } from "@hangbong/contracts"
import {
  getDb,
  sha256Hex,
  storeInvitations,
  storeMembers,
  stores,
  users,
} from "@hangbong/db"

import { env } from "../../env.js"
import { defaultEmailTransport, type EmailTransport } from "../../lib/email.js"
import { AppError } from "../../lib/errors.js"
import {
  buildInvitationEmail,
  buildInvitationUrl,
} from "../../lib/invitation-email-pure.js"
import { redis } from "../../lib/redis.js"
import {
  assertUserApproved,
  invalidateUserAuthCache,
} from "../../middleware/auth-merchant.js"
import { invalidateStoreAccess } from "../../middleware/rbac.js"
import { emitStoreNotifications } from "../notifications/service.js"
import { assertCanAssign } from "./service.js"

const db = getDb()

const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000
const INVITATIONS_PER_STORE_PER_HOUR = 30

type InvitationRow = typeof storeInvitations.$inferSelect

type InvitationDeps = {
  emailTransport?: EmailTransport
  logger?: { warn: (obj: Record<string, unknown>, msg: string) => void }
}

function newToken(): { token: string; tokenHash: string; expiresAt: Date } {
  const token = randomBytes(24).toString("base64url")
  return {
    token,
    tokenHash: sha256Hex(token),
    expiresAt: new Date(Date.now() + INVITATION_TTL_MS),
  }
}

/** Invitations email people outside the store, so cap how many a store sends. */
async function assertInvitationQuota(storeId: string): Promise<void> {
  const key = `invite:quota:${storeId}`
  const results = await redis
    .multi()
    .incr(key)
    .expire(key, 60 * 60, "NX")
    .exec()
  const count = Number(results?.[0]?.[1] ?? 0)
  if (count > INVITATIONS_PER_STORE_PER_HOUR) {
    throw new AppError(
      ERROR_CODES.RATE_LIMITED,
      429,
      "Too many invitations sent. Try again in an hour."
    )
  }
}

async function deliverInvitation(
  invitation: InvitationRow,
  token: string,
  actorUserId: string,
  deps?: InvitationDeps
) {
  const inviteUrl = buildInvitationUrl(env.MINI_APP_BASE_URL, token)
  const emailTransport = deps?.emailTransport ?? defaultEmailTransport
  let emailSent = false

  if (emailTransport.isEmailConfigured()) {
    try {
      const [[store], [inviter]] = await Promise.all([
        db
          .select({ name: stores.name })
          .from(stores)
          .where(eq(stores.id, invitation.storeId))
          .limit(1),
        db
          .select({ displayName: users.displayName })
          .from(users)
          .where(eq(users.id, actorUserId))
          .limit(1),
      ])
      const email = buildInvitationEmail({
        storeName: store?.name ?? "",
        inviterName: inviter?.displayName ?? "",
        email: invitation.email,
        role: invitation.role,
        inviteUrl,
        expiresAt: invitation.expiresAt,
      })
      await emailTransport.sendEmail({ to: invitation.email, ...email })
      emailSent = true
    } catch (error) {
      deps?.logger?.warn(
        {
          invitationId: invitation.id,
          error: error instanceof Error ? error.message : "Unknown error",
        },
        "Failed to send staff invitation email"
      )
    }
  }

  return {
    id: invitation.id,
    email: invitation.email,
    role: invitation.role,
    expiresAt: invitation.expiresAt.toISOString(),
    token,
    inviteUrl,
    emailSent,
  }
}

export async function createInvitation(
  input: {
    storeId: string
    actorRole: StoreRole
    actorUserId: string
    email: string
    role: StoreRole
  },
  deps?: InvitationDeps
) {
  assertCanAssign(input.actorRole, input.role)
  const email = input.email.trim().toLowerCase()

  const [member] = await db
    .select({ id: storeMembers.id })
    .from(storeMembers)
    .innerJoin(users, eq(users.id, storeMembers.userId))
    .where(
      and(
        eq(storeMembers.storeId, input.storeId),
        sql`lower(${users.email}) = ${email}`
      )
    )
    .limit(1)
  if (member) {
    throw new AppError(
      ERROR_CODES.CONFLICT,
      409,
      "This person is already on the team"
    )
  }
  await assertInvitationQuota(input.storeId)

  const { token, tokenHash, expiresAt } = newToken()
  const invitation = await db.transaction(async (tx) => {
    // Inviting the same address again replaces the open invitation, so only
    // the newest link works. The lock keeps two quick submits from racing.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`${input.storeId}:${email}`}, 0))`
    )
    const open = await tx
      .select({ role: storeInvitations.role })
      .from(storeInvitations)
      .where(openInvitationsFor(input.storeId, email))
    for (const row of open) assertCanAssign(input.actorRole, row.role)
    await tx
      .delete(storeInvitations)
      .where(openInvitationsFor(input.storeId, email))
    const [created] = await tx
      .insert(storeInvitations)
      .values({
        storeId: input.storeId,
        email,
        role: input.role,
        tokenHash,
        invitedByUserId: input.actorUserId,
        expiresAt,
      })
      .returning()
    if (!created) throw new Error("invitation insert failed")
    return created
  })

  return deliverInvitation(invitation, token, input.actorUserId, deps)
}

function openInvitationsFor(storeId: string, email: string) {
  return and(
    eq(storeInvitations.storeId, storeId),
    eq(storeInvitations.email, email),
    isNull(storeInvitations.acceptedAt)
  )
}

async function loadOpenInvitation(
  storeId: string,
  invitationId: string
): Promise<InvitationRow> {
  const [invitation] = await db
    .select()
    .from(storeInvitations)
    .where(
      and(
        eq(storeInvitations.id, invitationId),
        eq(storeInvitations.storeId, storeId),
        isNull(storeInvitations.acceptedAt)
      )
    )
    .limit(1)
  if (!invitation) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Invitation not found")
  }
  return invitation
}

/** Issues a new link, because only a hash of the previous one is stored. */
export async function resendInvitation(
  input: {
    storeId: string
    invitationId: string
    actorRole: StoreRole
    actorUserId: string
  },
  deps?: InvitationDeps
) {
  const invitation = await loadOpenInvitation(input.storeId, input.invitationId)
  return createInvitation(
    {
      storeId: input.storeId,
      actorRole: input.actorRole,
      actorUserId: input.actorUserId,
      email: invitation.email,
      role: invitation.role,
    },
    deps
  )
}

export async function cancelInvitation(input: {
  storeId: string
  invitationId: string
  actorRole: StoreRole
}) {
  const invitation = await loadOpenInvitation(input.storeId, input.invitationId)
  assertCanAssign(input.actorRole, invitation.role)
  await db
    .delete(storeInvitations)
    .where(openInvitationsFor(input.storeId, invitation.email))
  return { id: invitation.id }
}

export async function listInvitations(storeId: string) {
  const rows = await db
    .select()
    .from(storeInvitations)
    .where(eq(storeInvitations.storeId, storeId))
    .orderBy(desc(storeInvitations.createdAt))
  return rows.map((row) => ({
    id: row.id,
    email: row.email,
    role: row.role,
    expiresAt: row.expiresAt.toISOString(),
    acceptedAt: row.acceptedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  }))
}

function unknownInvitation(): AppError {
  return new AppError(
    ERROR_CODES.NOT_FOUND,
    404,
    "Invitation is expired or unknown"
  )
}

async function findInvitationByToken(token: string) {
  const [row] = await db
    .select({
      invitation: storeInvitations,
      storeName: stores.name,
      inviterName: users.displayName,
    })
    .from(storeInvitations)
    .innerJoin(stores, eq(stores.id, storeInvitations.storeId))
    .innerJoin(users, eq(users.id, storeInvitations.invitedByUserId))
    .where(
      and(
        eq(storeInvitations.tokenHash, sha256Hex(token)),
        isNull(stores.deletedAt)
      )
    )
    .limit(1)
  return row
}

export async function previewInvitation(token: string) {
  const row = await findInvitationByToken(token)
  if (!row) throw unknownInvitation()
  const { invitation } = row
  const status = invitation.acceptedAt
    ? ("accepted" as const)
    : invitation.expiresAt.getTime() <= Date.now()
      ? ("expired" as const)
      : ("pending" as const)
  return {
    storeName: row.storeName,
    inviterName: row.inviterName,
    email: invitation.email,
    role: invitation.role,
    expiresAt: invitation.expiresAt.toISOString(),
    status,
  }
}

export async function acceptInvitation(token: string, userId: string) {
  const row = await findInvitationByToken(token)
  const invitation = row?.invitation
  if (
    !invitation ||
    invitation.acceptedAt ||
    invitation.expiresAt.getTime() <= Date.now()
  ) {
    throw unknownInvitation()
  }
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)
  if (
    !user ||
    !user.email ||
    user.email.toLowerCase() !== invitation.email.toLowerCase()
  ) {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      403,
      "This invitation was sent to another email"
    )
  }
  if (user.approvalStatus === "rejected") {
    assertUserApproved(user)
  }
  const shouldAutoApprove = user.approvalStatus === "pending"
  const { role, joined } = await db.transaction(async (tx) => {
    // Claim the invitation first: it may have been cancelled, replaced or
    // accepted since it was read.
    const [claimed] = await tx
      .update(storeInvitations)
      .set({ acceptedAt: new Date() })
      .where(
        and(
          eq(storeInvitations.id, invitation.id),
          isNull(storeInvitations.acceptedAt),
          gt(storeInvitations.expiresAt, new Date())
        )
      )
      .returning({ role: storeInvitations.role })
    if (!claimed) throw unknownInvitation()
    await tx
      .delete(storeInvitations)
      .where(
        and(
          openInvitationsFor(invitation.storeId, invitation.email),
          ne(storeInvitations.id, invitation.id)
        )
      )
    // An existing member keeps their role, so an old invitation can never
    // demote an owner.
    const [created] = await tx
      .insert(storeMembers)
      .values({
        storeId: invitation.storeId,
        userId,
        role: claimed.role,
        receiveOrderAlerts: true,
      })
      .onConflictDoNothing({
        target: [storeMembers.storeId, storeMembers.userId],
      })
      .returning({ role: storeMembers.role })
    if (shouldAutoApprove) {
      await tx
        .update(users)
        .set({
          approvalStatus: "approved",
          reviewedAt: new Date(),
          reviewNote: "Auto-approved via store staff invitation",
          updatedAt: new Date(),
        })
        .where(and(eq(users.id, userId), eq(users.approvalStatus, "pending")))
    }
    if (created) return { role: created.role, joined: true }
    const [existing] = await tx
      .select({ role: storeMembers.role })
      .from(storeMembers)
      .where(
        and(
          eq(storeMembers.storeId, invitation.storeId),
          eq(storeMembers.userId, userId)
        )
      )
      .limit(1)
    return { role: existing?.role ?? claimed.role, joined: false }
  })
  if (shouldAutoApprove) {
    invalidateUserAuthCache(userId)
  }
  await invalidateStoreAccess(invitation.storeId)
  if (joined) {
    await emitStoreNotifications({
      storeId: invitation.storeId,
      permission: "team:view",
      excludeUserId: userId,
      type: "team.invite_accepted",
      severity: "info",
      title: "Team invitation accepted",
      body: `${user.displayName || user.email} joined as ${role}.`,
      href: "/dashboard/team",
      entityType: "store_invitation",
      entityId: invitation.id,
      metadata: { invitationId: invitation.id, userId, role },
      dedupeKey: `invite:accepted:${invitation.id}`,
    })
  }
  return { storeId: invitation.storeId, role }
}
