"use client";

// 라벨·오류 문구를 포함한 공통 단일 선택 드롭다운(Radix Select 기반).
// - 키보드(방향키·Home/End·첫 글자 이동·Enter/Space·Esc), 스크린리더(combobox/listbox), 바깥 클릭 닫기는 Radix가 처리
// - 목록은 필드 아래 8px에 필드와 같은 너비로 열리고, 공간이 부족하면 위로 열리거나 남은 높이 안에서 스크롤
// - 선택 입력(clearLabel)이면 목록 맨 위의 placeholder 행으로 선택을 해제(예전 폼의 <option value="">와 같은 방식)
import * as RadixSelect from "@radix-ui/react-select";
import { Check, ChevronDown } from "lucide-react";
import { useId, type ReactNode } from "react";
import { cx } from "@/lib/utils/cx";

/**
 * Figma: Phase 4 · Local components › Select Field (288:580), State = Default | Filled | Error | Open,
 * options: 12/21 Contact - Lead Source › Select Option (Default | Highlighted × Selected).
 * Trigger matches Input (56px, radius 4, 18px side padding, MDK/Body); highlighted option = charcoal + white,
 * selected option = Lucide Check on the right.
 */
type SelectProps = {
  label: ReactNode;
  /** "" = nothing selected (placeholder shown). */
  value: string;
  onChange: (value: string) => void;
  options: readonly string[];
  placeholder: string;
  /** Optional field: adds a first row with the placeholder text that clears the selection. */
  clearable?: boolean;
  error?: string;
  id?: string;
  className?: string;
};

/** Radix items cannot use "" as a value, so the clear row uses this and is mapped back to "". */
const CLEAR_VALUE = "__clear__";

/** Same border technique as Input: inset shadows, so 1px → 1.5px does not shift the layout. */
const BORDER = "shadow-[inset_0_0_0_1px_var(--color-mdk-light-gray)]";
const BORDER_ERROR = "shadow-[inset_0_0_0_1.5px_var(--color-mdk-error)]";

const ITEM =
  "flex cursor-pointer items-center gap-3 px-[18px] py-[10px] text-mdk-body outline-none select-none data-[highlighted]:bg-mdk-charcoal data-[highlighted]:text-mdk-white";

export function Select({ label, value, onChange, options, placeholder, clearable, error, id, className }: SelectProps) {
  const autoId = useId();
  const triggerId = id ?? autoId;
  const errorId = `${triggerId}-error`;

  return (
    <div className={cx("font-mdk flex flex-col gap-2", className)}>
      <label htmlFor={triggerId} className="text-mdk-label text-mdk-charcoal">
        {label}
      </label>
      <RadixSelect.Root value={value} onValueChange={(next) => onChange(next === CLEAR_VALUE ? "" : next)}>
        <RadixSelect.Trigger
          id={triggerId}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className={cx(
            "group flex h-14 w-full min-w-0 items-center gap-3 rounded-[4px] bg-mdk-white px-[18px] text-left text-mdk-body text-mdk-charcoal outline-none",
            "data-[placeholder]:text-mdk-charcoal-muted",
            // Literal classes (Tailwind only generates classes it can read in the source).
            error
              ? BORDER_ERROR
              : cx(
                  BORDER,
                  "focus-visible:shadow-[inset_0_0_0_1.5px_var(--color-mdk-charcoal)] data-[state=open]:shadow-[inset_0_0_0_1.5px_var(--color-mdk-charcoal)]",
                ),
          )}
        >
          <span className="min-w-0 flex-1 truncate">
            <RadixSelect.Value placeholder={placeholder} />
          </span>
          <RadixSelect.Icon asChild>
            <ChevronDown
              aria-hidden="true"
              strokeWidth={1.5}
              className="size-4 shrink-0 text-mdk-charcoal transition-transform group-data-[state=open]:rotate-180 motion-reduce:transition-none"
            />
          </RadixSelect.Icon>
        </RadixSelect.Trigger>
        <RadixSelect.Portal>
          <RadixSelect.Content
            position="popper"
            sideOffset={8}
            // Keep clear of the sticky Navbar (72px) at the top and the screen edge at the bottom.
            collisionPadding={{ top: 88, bottom: 16, left: 16, right: 16 }}
            className={cx(
              "font-mdk z-[45] w-[var(--radix-select-trigger-width)] overflow-hidden rounded-[4px] border border-mdk-light-gray bg-mdk-white",
              "max-h-[var(--radix-select-content-available-height)]",
            )}
          >
            <RadixSelect.Viewport className="py-2">
              {clearable ? (
                <RadixSelect.Item value={CLEAR_VALUE} className={cx(ITEM, "text-mdk-charcoal-muted")}>
                  <RadixSelect.ItemText>{placeholder}</RadixSelect.ItemText>
                </RadixSelect.Item>
              ) : null}
              {options.map((option) => (
                <RadixSelect.Item key={option} value={option} className={cx(ITEM, "text-mdk-charcoal")}>
                  <span className="min-w-0 flex-1">
                    <RadixSelect.ItemText>{option}</RadixSelect.ItemText>
                  </span>
                  <RadixSelect.ItemIndicator className="shrink-0">
                    <Check aria-hidden="true" strokeWidth={1.5} className="size-4" />
                  </RadixSelect.ItemIndicator>
                </RadixSelect.Item>
              ))}
            </RadixSelect.Viewport>
          </RadixSelect.Content>
        </RadixSelect.Portal>
      </RadixSelect.Root>
      {error ? (
        <p id={errorId} className="text-mdk-caption text-mdk-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}
