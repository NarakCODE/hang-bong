import { Bubble, BubbleContent } from "@workspace/ui/components/ui/bubble"
import { Message, MessageContent } from "@workspace/ui/components/ui/message"

/**
 * ReUI `c-message-1`: two-sided conversation pattern fitted to NarakUI tokens.
 * `align="end"` flips row direction on `Message` while `Bubble` carries visual side contrast.
 */
export function Pattern() {
  return (
    <div className="mx-auto flex w-full max-w-sm flex-col gap-6">
      <Message>
        <MessageContent>
          <Bubble variant="muted">
            <BubbleContent>
              Staging is green on 4.2. Want me to promote it?
            </BubbleContent>
          </Bubble>
        </MessageContent>
      </Message>

      <Message align="end">
        <MessageContent>
          <Bubble>
            <BubbleContent>
              Hold it. The billing migration has to go out in the same release.
            </BubbleContent>
          </Bubble>
        </MessageContent>
      </Message>

      <Message>
        <MessageContent>
          <Bubble variant="muted">
            <BubbleContent>
              Understood. The migration lands after the 2pm review.
            </BubbleContent>
          </Bubble>
        </MessageContent>
      </Message>

      <Message align="end">
        <MessageContent>
          <Bubble>
            <BubbleContent>
              Then I will cut the tag straight after.
            </BubbleContent>
          </Bubble>
        </MessageContent>
      </Message>
    </div>
  )
}
