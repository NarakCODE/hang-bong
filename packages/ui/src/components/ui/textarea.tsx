'use client';

import {
  useId,
  type ComponentProps,
  type ComponentPropsWithoutRef,
  type ReactNode,
  type Ref,
} from 'react';
import { cn } from '@workspace/ui/lib/utils';

export type TextareaSize = 'small' | 'regular' | 'large';
export type TextareaVariant = 'control' | 'chromeless';

const TEXTAREA_SIZE_CLASSES: Record<TextareaSize, string> = {
  small: 'min-h-16 rounded-sm px-2 py-1.5 text-body-mini-regular',
  regular: 'min-h-20.5 rounded-md px-2.5 py-2 text-base sm:text-body-small-regular',
  large: 'min-h-28 rounded-md px-3 py-2 text-body-regular',
};

export interface TextareaProps extends ComponentProps<'textarea'> {
  /** Label text for the textarea field. */
  label?: ReactNode;
  /** Size of the textarea typography. */
  size?: TextareaSize;
  /** Whether the field renders its own surface (`control`) or sits transparently in place (`chromeless`). */
  variant?: TextareaVariant;
  /** Helper text displayed below the textarea. */
  hint?: ReactNode;
  /** Whether to display the textarea in an error state. */
  error?: boolean;
  /** Error message shown below the textarea while `error` is true. */
  errorMessage?: string;
  /** End label displayed below the textarea opposite the hint or error message. */
  endLabel?: ReactNode;
  /** Whether to use content-based automatic field sizing (`field-sizing-content`). */
  fieldSizing?: boolean;
  /** Additional CSS classes applied to the textarea container. */
  className?: string;
  /** Additional CSS classes applied to the native textarea element. */
  contentClassName?: string;
  /** Alias for outer container classes preserved for backward compatibility. */
  wrapperClassName?: string;
  /** Extra props spread onto the native textarea element. */
  inputRest?: ComponentPropsWithoutRef<'textarea'>;
  /** Ref to the outer container element. */
  containerRef?: Ref<HTMLDivElement>;
}

/** Multi-line text input with sizes, error/read-only/disabled states, auto-sizing, and chromeless in-place editing. */
function Textarea({
  label,
  placeholder,
  disabled = false,
  readOnly = false,
  required = false,
  size = 'regular',
  variant = 'control',
  id,
  hint,
  value,
  defaultValue,
  error = false,
  errorMessage,
  onChange,
  endLabel,
  fieldSizing = true,
  className,
  contentClassName,
  wrapperClassName,
  inputRest,
  containerRef,
  ...restProps
}: TextareaProps) {
  const generatedId = useId();
  const isInputGroupControl =
    (restProps as Record<string, unknown>)['data-slot'] === 'input-group-control';
  const resolvedId = inputRest?.id ?? id ?? generatedId;

  const hasErrorText = Boolean(error && errorMessage);
  const hasHintText = Boolean(hint && !hasErrorText);
  const errorId = `${resolvedId}-error`;
  const hintId = `${resolvedId}-hint`;

  const describedBy =
    [
      inputRest?.['aria-describedby'] ?? restProps['aria-describedby'],
      hasErrorText ? errorId : undefined,
      hasHintText ? hintId : undefined,
    ]
      .filter(Boolean)
      .join(' ') || undefined;

  const textareaProps: ComponentProps<'textarea'> = {
    placeholder,
    disabled,
    readOnly,
    required,
    value,
    defaultValue,
    onChange,
    'aria-invalid': error ? true : restProps['aria-invalid'],
    'aria-errormessage': hasErrorText ? errorId : restProps['aria-errormessage'],
    'aria-describedby': describedBy,
    ...restProps,
    ...inputRest,
    id: resolvedId,
  };

  if (isInputGroupControl) {
    return (
      <textarea
        data-size={size}
        data-variant={variant}
        className={cn(
          'w-full resize-none bg-transparent text-base text-text-primary outline-none placeholder:select-none placeholder:font-normal placeholder:text-text-tertiary disabled:cursor-not-allowed disabled:text-text-quaternary sm:text-body-small-regular',
          fieldSizing && 'field-sizing-content',
          className,
          contentClassName,
        )}
        {...textareaProps}
      />
    );
  }

  const sizeClass =
    size === 'small' ? 'text-body-small-regular' : 'text-body-regular';

  const textareaClasses =
    variant === 'chromeless'
      ? cn(
          'block min-h-0 w-full resize-none border-0 bg-transparent p-0 text-text-primary outline-none forced-colors:focus-visible:outline-2 forced-colors:focus-visible:outline-[Highlight] placeholder:select-none placeholder:font-normal placeholder:text-text-tertiary',
          sizeClass,
          disabled && 'cursor-not-allowed text-text-quaternary placeholder:text-text-quaternary',
          readOnly && !disabled && 'cursor-default',
          fieldSizing && 'field-sizing-content',
          contentClassName,
        )
      : cn(
          'h-full w-full resize-none border-[1.5px] border-transparent outline-none transition-[background-color,border-color,box-shadow] duration-150 ease-out placeholder:select-none placeholder:font-normal motion-reduce:transition-none',
          TEXTAREA_SIZE_CLASSES[size],
          disabled
            ? 'cursor-not-allowed bg-bg-tertiary text-text-quaternary placeholder:text-text-quaternary dark:bg-bg-secondary'
            : readOnly
              ? 'cursor-default bg-control-bg text-text-primary shadow-low placeholder:text-text-tertiary focus-visible:border-border-gray focus-visible:ring-[3px] focus-visible:ring-ring/10 forced-colors:focus-visible:outline-2 forced-colors:focus-visible:outline-[Highlight] dark:bg-bg-secondary'
              : 'bg-control-bg text-text-primary shadow-low placeholder:text-text-tertiary focus-visible:border-ring/70 focus-visible:ring-[3px] focus-visible:ring-ring/20 not-focus-visible:hover:bg-control-hover forced-colors:focus-visible:outline-2 forced-colors:focus-visible:outline-[Highlight] dark:bg-bg-secondary dark:not-focus-visible:hover:bg-control-bg',
          error &&
            !disabled &&
            'border-fill-red focus-visible:border-fill-red focus-visible:ring-fill-red/20',
          fieldSizing && 'field-sizing-content',
          contentClassName,
        );

  const footerMessage = hasErrorText ? (
    <span id={errorId} className="select-none text-body-small-medium text-red-emphasis">
      {errorMessage}
    </span>
  ) : hasHintText ? (
    <span id={hintId} className="select-none text-body-mini-regular text-text-tertiary">
      {hint}
    </span>
  ) : null;

  return (
    <div
      ref={containerRef}
      data-slot="textarea-wrapper"
      className={cn('flex flex-col gap-2', className, wrapperClassName)}
    >
      {label ? (
        <div className="flex justify-between gap-2">
          <label
            className="w-max select-none text-body-small-medium text-text-primary"
            htmlFor={resolvedId}
          >
            {label}
          </label>
        </div>
      ) : null}

      <div className="relative h-full w-full">
        <textarea
          data-slot="textarea"
          data-size={size}
          data-variant={variant}
          className={textareaClasses}
          {...textareaProps}
        />
      </div>

      {footerMessage || endLabel ? (
        endLabel ? (
          <div className="flex items-center justify-between gap-2">
            <div>{footerMessage}</div>
            <div className="shrink-0 text-body-mini-regular text-text-tertiary">
              {endLabel}
            </div>
          </div>
        ) : (
          footerMessage
        )
      ) : null}
    </div>
  );
}

export { Textarea };
