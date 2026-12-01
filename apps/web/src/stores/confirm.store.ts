import type { ReactNode } from "react";
import { create } from "zustand";

export type ConfirmVariant = "default" | "warning" | "destructive";

export interface ConfirmInputConfig {
  label: string;
  placeholder?: string;
  defaultValue?: string;
  required?: boolean;
}

export interface ConfirmSelectOption {
  label: string;
  value: string;
}

export interface ConfirmSelectConfig {
  label: string;
  options: ConfirmSelectOption[];
  defaultValue?: string;
}

export interface ConfirmResult {
  confirmed: boolean;
  inputValue?: string;
  selectValue?: string;
}

export interface ConfirmOptions {
  title: string;
  description?: ReactNode;
  variant?: ConfirmVariant;
  confirmText?: string;
  cancelText?: string;
  /** Hide cancel button (alert mode) */
  hideCancel?: boolean;
  /** Optional text input (e.g. moderation reason) */
  input?: ConfirmInputConfig;
  /** Optional select dropdown (e.g. timeout duration) */
  select?: ConfirmSelectConfig;
  /** Optional async handler — dialog shows a loading spinner until resolved */
  onConfirm?: (payload: {
    inputValue?: string;
    selectValue?: string;
  }) => Promise<void> | void;
}

interface ConfirmStoreState {
  open: boolean;
  options: ConfirmOptions | null;
  resolve: ((result: ConfirmResult) => void) | null;
  openConfirm: (options: ConfirmOptions) => Promise<ConfirmResult>;
  close: (result: ConfirmResult) => void;
}

export const useConfirmStore = create<ConfirmStoreState>((set, get) => ({
  open: false,
  options: null,
  resolve: null,

  openConfirm: (options) => {
    const prev = get().resolve;
    if (prev) prev({ confirmed: false });
    return new Promise<ConfirmResult>((resolve) => {
      set({ open: true, options, resolve });
    });
  },

  close: (result) => {
    const resolver = get().resolve;
    set({ open: false, options: null, resolve: null });
    if (resolver) resolver(result);
  },
}));

/** Imperative confirm dialog — usable anywhere without boilerplate state. */
export function confirmDialog(options: ConfirmOptions): Promise<ConfirmResult> {
  return useConfirmStore.getState().openConfirm(options);
}

/** Imperative alert dialog (single OK button). */
export function alertDialog(
  options: Omit<ConfirmOptions, "hideCancel" | "cancelText">,
): Promise<ConfirmResult> {
  return useConfirmStore.getState().openConfirm({
    confirmText: "Đã hiểu",
    ...options,
    hideCancel: true,
  });
}
