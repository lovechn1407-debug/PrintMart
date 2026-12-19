"use client";

import React from "react";
// @ts-ignore - aliased in next.config.ts directly to real @heroui/react v3.2.7
import * as HeroUI from "@heroui/react-original";
import { Check, X } from "lucide-react";

// Direct genuine HeroUI v3.2.7 exports (no legacy v2 adapter wrappers)
export const Card: any = HeroUI.Card;
export const Button: any = HeroUI.Button;
export const Chip: any = HeroUI.Chip;
export const Avatar: any = HeroUI.Avatar;
export const Badge: any = HeroUI.Badge;
export const Alert: any = HeroUI.Alert;
export const CloseButton: any = HeroUI.CloseButton;
export const Separator: any = HeroUI.Separator;
export const Surface: any = HeroUI.Surface;
export const Spinner: any = HeroUI.Spinner;
export const Skeleton: any = HeroUI.Skeleton;
export const EmptyState: any = HeroUI.EmptyState;
export const ProgressBar: any = HeroUI.ProgressBar;
export const Tabs: any = HeroUI.Tabs;
export const Table: any = HeroUI.Table;
export const Drawer: any = HeroUI.Drawer;
export const Modal: any = HeroUI.Modal;
export const Select: any = HeroUI.Select;
export const ListBox: any = HeroUI.ListBox;
export const ListBoxItem: any = HeroUI.ListBoxItem;
export const Switch: any = HeroUI.Switch;
export const Checkbox: any = HeroUI.Checkbox;
export const RadioGroup: any = HeroUI.RadioGroup;
export const Radio: any = HeroUI.Radio;
export const TextField: any = HeroUI.TextField;
export const TextArea: any = HeroUI.TextArea;
export const SearchField: any = HeroUI.SearchField;
export const Input: any = HeroUI.Input;
export const InputGroup: any = HeroUI.InputGroup;
export const Label: any = HeroUI.Label;
export const Description: any = HeroUI.Description;
export const FieldError: any = HeroUI.FieldError;
export const Dropdown: any = HeroUI.Dropdown;
export const Tooltip: any = HeroUI.Tooltip;
export const ScrollShadow: any = HeroUI.ScrollShadow;
export const ButtonGroup: any = HeroUI.ButtonGroup;
export const Disclosure: any = HeroUI.Disclosure;

// ── Responsive Page Header ───────────────────────────────────────────────────
export function AdminPageHeader({
  title,
  description,
  badge,
  actions,
}: {
  title: string;
  description?: string;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
            {title}
          </h1>
          {badge}
        </div>
        {description && (
          <p className="text-xs sm:text-sm text-muted leading-relaxed max-w-2xl">
            {description}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {actions}
        </div>
      )}
    </div>
  );
}

// ── Native HeroUI v3 KPI Stat Card ───────────────────────────────────────────
export function AdminStatCard({
  label,
  value,
  icon,
  tone = "accent",
  meta,
}: {
  label: string;
  value: React.ReactNode;
  icon: React.ReactNode;
  tone?: "accent" | "warning" | "danger" | "default" | "success";
  meta?: React.ReactNode;
}) {
  const toneClass: Record<string, string> = {
    accent: "bg-accent-soft text-accent-soft-foreground",
    success: "bg-emerald-500/10 text-emerald-700",
    warning: "bg-amber-500/12 text-amber-700",
    danger: "bg-rose-500/10 text-rose-600",
    default: "bg-default text-muted",
  };

  return (
    <Card className="h-full shadow-xs" variant="default">
      <Card.Content className="flex flex-row items-start justify-between gap-3 p-4 sm:p-5">
        <div className="min-w-0 space-y-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted block truncate">
            {label}
          </span>
          <div className="text-2xl sm:text-[1.65rem] font-extrabold tracking-tight text-foreground tabular-nums leading-none">
            {value}
          </div>
          {meta && <div className="pt-1 flex flex-wrap items-center gap-1.5">{meta}</div>}
        </div>
        <div
          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
            toneClass[tone] || toneClass.default
          }`}
        >
          {icon}
        </div>
      </Card.Content>
    </Card>
  );
}

// ── Native HeroUI v3 SearchField Wrapper ─────────────────────────────────────
export function AdminSearchField({
  value,
  onChange,
  placeholder = "Search...",
  className = "",
}: {
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  className?: string;
}) {
  return (
    <SearchField
      value={value}
      onChange={(v: string) => onChange(v)}
      className={`w-full ${className}`}
      aria-label={placeholder}
    >
      <SearchField.Group className="w-full rounded-xl bg-surface shadow-xs">
        <SearchField.SearchIcon />
        <SearchField.Input placeholder={placeholder} className="text-xs sm:text-sm" />
        <SearchField.ClearButton />
      </SearchField.Group>
    </SearchField>
  );
}

// ── Native HeroUI v3 Text Input Field ────────────────────────────────────────
export function AdminTextField({
  label,
  description,
  value,
  onChange,
  placeholder,
  type = "text",
  isRequired,
  isDisabled,
  className = "",
  inputClassName = "",
  maxLength,
  min,
  max,
  step,
  prefix,
  inputRef,
  onDragOver,
  onDragLeave,
  onDrop,
  onKeyDown,
}: {
  label?: string;
  description?: string;
  value: string | number;
  onChange: (val: string) => void;
  placeholder?: string;
  type?: string;
  isRequired?: boolean;
  isDisabled?: boolean;
  className?: string;
  inputClassName?: string;
  maxLength?: number;
  min?: number | string;
  max?: number | string;
  step?: number | string;
  prefix?: React.ReactNode;
  inputRef?: React.Ref<HTMLInputElement>;
  onDragOver?: React.DragEventHandler<HTMLInputElement>;
  onDragLeave?: React.DragEventHandler<HTMLInputElement>;
  onDrop?: React.DragEventHandler<HTMLInputElement>;
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>;
}) {
  return (
    <TextField
      isRequired={isRequired}
      isDisabled={isDisabled}
      className={`flex flex-col gap-1.5 w-full ${className}`}
    >
      {label && <Label className="text-xs font-semibold text-foreground">{label}</Label>}
      {prefix ? (
        <InputGroup fullWidth className="rounded-xl">
          <InputGroup.Prefix className="text-muted font-semibold text-sm">
            {prefix}
          </InputGroup.Prefix>
          <InputGroup.Input
            ref={inputRef}
            type={type}
            value={String(value)}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(e.target.value)}
            placeholder={placeholder}
            maxLength={maxLength}
            min={min}
            max={max}
            step={step}
            onDragOver={onDragOver}
            onDragLeave={onDragLeave}
            onDrop={onDrop}
            onKeyDown={onKeyDown}
            className={`text-sm ${inputClassName}`}
          />
        </InputGroup>
      ) : (
        <Input
          ref={inputRef}
          fullWidth
          type={type}
          value={String(value)}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(e.target.value)}
          placeholder={placeholder}
          maxLength={maxLength}
          min={min}
          max={max}
          step={step}
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
          onKeyDown={onKeyDown}
          className={`text-sm ${inputClassName}`}
        />
      )}
      {description && <Description className="text-[11px] text-muted">{description}</Description>}
    </TextField>
  );
}

// ── Native HeroUI v3 TextArea Field ──────────────────────────────────────────
export function AdminTextArea({
  label,
  description,
  value,
  onChange,
  placeholder,
  rows = 3,
  isRequired,
  isDisabled,
  className = "",
  textareaClassName = "",
  textareaRef,
  onDragOver,
  onDragLeave,
  onDrop,
}: {
  label?: string;
  description?: string;
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  rows?: number;
  isRequired?: boolean;
  isDisabled?: boolean;
  className?: string;
  textareaClassName?: string;
  textareaRef?: React.Ref<HTMLTextAreaElement>;
  onDragOver?: React.DragEventHandler<HTMLTextAreaElement>;
  onDragLeave?: React.DragEventHandler<HTMLTextAreaElement>;
  onDrop?: React.DragEventHandler<HTMLTextAreaElement>;
}) {
  return (
    <TextField
      isRequired={isRequired}
      isDisabled={isDisabled}
      className={`flex flex-col gap-1.5 w-full ${className}`}
    >
      {label && <Label className="text-xs font-semibold text-foreground">{label}</Label>}
      <TextArea
        ref={textareaRef}
        fullWidth
        rows={rows}
        value={value}
        onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => onChange(e.target.value)}
        placeholder={placeholder}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        className={`text-xs sm:text-sm ${textareaClassName}`}
      />
      {description && <Description className="text-[11px] text-muted">{description}</Description>}
    </TextField>
  );
}

// ── Native HeroUI v3 Switch Row ──────────────────────────────────────────────
export function AdminSwitch({
  isSelected,
  onChange,
  isDisabled,
  children,
  description,
  size = "sm",
  ariaLabel,
  className = "",
}: {
  isSelected: boolean;
  onChange: (checked: boolean) => void;
  isDisabled?: boolean;
  children?: React.ReactNode;
  description?: string;
  size?: "sm" | "md" | "lg";
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <Switch
      size={size}
      isSelected={isSelected}
      onChange={(val: boolean) => onChange(val)}
      isDisabled={isDisabled}
      aria-label={ariaLabel}
      className={className}
    >
      <Switch.Content className="flex items-center justify-between gap-3 w-full">
        {children && (
          <div className="min-w-0 flex-1">
            <Label className="text-xs sm:text-sm font-semibold text-foreground cursor-pointer block">
              {children}
            </Label>
            {description && (
              <Description className="text-[11px] text-muted block mt-0.5">
                {description}
              </Description>
            )}
          </div>
        )}
        <Switch.Control>
          <Switch.Thumb />
        </Switch.Control>
      </Switch.Content>
    </Switch>
  );
}

// ── Native HeroUI v3 Checkbox ────────────────────────────────────────────────
export function AdminCheckbox({
  isSelected,
  onChange,
  isDisabled,
  children,
  className = "",
  ariaLabel,
}: {
  isSelected: boolean;
  onChange: (checked: boolean) => void;
  isDisabled?: boolean;
  children?: React.ReactNode;
  className?: string;
  ariaLabel?: string;
}) {
  return (
    <Checkbox
      isSelected={isSelected}
      onChange={(val: boolean) => onChange(val)}
      isDisabled={isDisabled}
      aria-label={ariaLabel}
      className={className}
    >
      <Checkbox.Content className="flex items-center gap-2.5 w-full">
        <Checkbox.Control>
          <Checkbox.Indicator>
            {({ isSelected: checked }: { isSelected: boolean }) =>
              checked ? <Check className="w-3 h-3 stroke-[3]" /> : null
            }
          </Checkbox.Indicator>
        </Checkbox.Control>
        {children}
      </Checkbox.Content>
    </Checkbox>
  );
}

// ── Native HeroUI v3 Radio Option ────────────────────────────────────────────
export function AdminRadioOption({
  value,
  children,
  description,
  className = "",
}: {
  value: string;
  children: React.ReactNode;
  description?: string;
  className?: string;
}) {
  return (
    <Radio value={value} className={className}>
      <Radio.Content className="flex items-center gap-2.5">
        <Radio.Control>
          <Radio.Indicator />
        </Radio.Control>
        <div className="min-w-0">
          <Label className="text-xs sm:text-sm font-semibold text-foreground cursor-pointer block">
            {children}
          </Label>
          {description && (
            <Description className="text-[11px] text-muted block">{description}</Description>
          )}
        </div>
      </Radio.Content>
    </Radio>
  );
}

// ── Native HeroUI v3 Select ──────────────────────────────────────────────────
export interface AdminSelectOption {
  id: string;
  label: string;
  description?: string;
}

export function AdminSelect({
  label,
  value,
  onChange,
  options,
  placeholder = "Select option",
  className = "",
}: {
  label?: string;
  value: string;
  onChange: (val: string) => void;
  options: AdminSelectOption[];
  placeholder?: string;
  className?: string;
}) {
  return (
    <Select
      fullWidth
      selectedKey={value}
      onSelectionChange={(key: any) => {
        if (key != null) onChange(String(key));
      }}
      placeholder={placeholder}
      className={`flex flex-col gap-1.5 ${className}`}
    >
      {label && <Label className="text-xs font-semibold text-foreground">{label}</Label>}
      <Select.Trigger className="rounded-xl text-xs sm:text-sm">
        <Select.Value />
        <Select.Indicator />
      </Select.Trigger>
      <Select.Popover>
        <ListBox>
          {options.map((opt) => (
            <ListBox.Item key={opt.id} id={opt.id} textValue={opt.label}>
              <div className="flex flex-col">
                <Label className="text-xs sm:text-sm font-medium">{opt.label}</Label>
                {opt.description && (
                  <Description className="text-[11px] text-muted">{opt.description}</Description>
                )}
              </div>
              <ListBox.ItemIndicator />
            </ListBox.Item>
          ))}
        </ListBox>
      </Select.Popover>
    </Select>
  );
}

// ── Native HeroUI v3 Alert Banner ────────────────────────────────────────────
export function AdminAlert({
  status = "success",
  title,
  description,
  onDismiss,
}: {
  status?: "success" | "danger" | "warning" | "accent" | "default";
  title?: string;
  description: string;
  onDismiss?: () => void;
}) {
  return (
    <Alert status={status} className="shadow-xs">
      <Alert.Indicator />
      <Alert.Content className="flex-1 min-w-0">
        {title && <Alert.Title className="text-xs sm:text-sm font-semibold">{title}</Alert.Title>}
        <Alert.Description className="text-xs">{description}</Alert.Description>
      </Alert.Content>
      {onDismiss && (
        <CloseButton onPress={onDismiss} aria-label="Dismiss alert">
          <X className="w-3.5 h-3.5" />
        </CloseButton>
      )}
    </Alert>
  );
}

// ── Native HeroUI v3 Modal Dialog ────────────────────────────────────────────
export function AdminModal({
  isOpen,
  onOpenChange,
  title,
  subtitle,
  size = "md",
  children,
  footer,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  size?: "xs" | "sm" | "md" | "lg" | "cover" | "full";
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <Modal.Backdrop isOpen={isOpen} onOpenChange={onOpenChange} variant="blur">
      <Modal.Container size={size} placement="auto" scroll="inside">
        <Modal.Dialog className="w-full max-h-[92dvh]">
          <Modal.CloseTrigger />
          <Modal.Header>
            <Modal.Heading className="text-base sm:text-lg font-bold text-foreground">
              {title}
            </Modal.Heading>
            {subtitle && (
              <div className="text-xs text-muted mt-0.5">{subtitle}</div>
            )}
          </Modal.Header>
          <Modal.Body className="flex flex-col gap-4">{children}</Modal.Body>
          {footer && (
            <Modal.Footer className="flex flex-wrap items-center justify-end gap-2">
              {footer}
            </Modal.Footer>
          )}
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

// ── Native HeroUI v3 ProgressBar ─────────────────────────────────────────────
export function AdminProgress({
  value,
  label,
  valueLabel,
}: {
  value: number;
  label?: string;
  valueLabel?: string;
}) {
  return (
    <ProgressBar value={Math.min(100, Math.max(0, value))} color="accent" className="w-full">
      {(label || valueLabel) && (
        <div className="flex items-center justify-between text-xs font-medium mb-1.5">
          {label && <Label className="text-foreground font-semibold">{label}</Label>}
          <ProgressBar.Output className="text-muted font-mono">
            {valueLabel ?? `${Math.round(value)}%`}
          </ProgressBar.Output>
        </div>
      )}
      <ProgressBar.Track>
        <ProgressBar.Fill />
      </ProgressBar.Track>
    </ProgressBar>
  );
}

// ── Native HeroUI v3 Empty State ─────────────────────────────────────────────
export function AdminEmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <EmptyState className="py-10 px-4 flex flex-col items-center justify-center text-center gap-2.5">
      <div className="w-12 h-12 rounded-2xl bg-default flex items-center justify-center text-muted">
        {icon}
      </div>
      <div className="space-y-1 max-w-sm">
        <p className="text-sm font-semibold text-foreground">{title}</p>
        {description && <p className="text-xs text-muted leading-relaxed">{description}</p>}
      </div>
      {action && <div className="pt-1">{action}</div>}
    </EmptyState>
  );
}

// ── Native HeroUI v3 Data Table Wrapper ──────────────────────────────────────
export function AdminDataTable({
  ariaLabel,
  columns,
  children,
  emptyContent,
}: {
  ariaLabel: string;
  columns: { key: string; label: string; isRowHeader?: boolean; className?: string }[];
  children: React.ReactNode;
  emptyContent?: React.ReactNode;
}) {
  return (
    <Table variant="secondary" className="w-full">
      <Table.ScrollContainer>
        <Table.Content aria-label={ariaLabel}>
          <Table.Header>
            {columns.map((col, idx) => (
              <Table.Column
                key={col.key}
                id={col.key}
                isRowHeader={col.isRowHeader ?? idx === 0}
                className={col.className}
              >
                {col.label}
              </Table.Column>
            ))}
          </Table.Header>
          <Table.Body renderEmptyState={emptyContent ? () => <>{emptyContent}</> : undefined}>
            {children}
          </Table.Body>
        </Table.Content>
      </Table.ScrollContainer>
    </Table>
  );
}
