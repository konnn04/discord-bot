import { useEffect, useState } from "react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useConfirmStore } from "@/stores/confirm.store";
import { AlertTriangle, Info, Loader2, ShieldAlert } from "lucide-react";

/**
 * Global confirm / alert dialog mounted once at the app root.
 * Trigger anywhere via `confirmDialog(...)` or `alertDialog(...)`.
 */
export function GlobalConfirmDialog() {
  const { open, options, close } = useConfirmStore();
  const [inputValue, setInputValue] = useState("");
  const [selectValue, setSelectValue] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (open && options) {
      setInputValue(options.input?.defaultValue ?? "");
      setSelectValue(
        options.select?.defaultValue ??
          options.select?.options?.[0]?.value ??
          "",
      );
      setLoading(false);
    }
  }, [open, options]);

  if (!options) return null;

  const variant = options.variant ?? "default";
  const isConfirmDisabled =
    loading || (Boolean(options.input?.required) && !inputValue.trim());

  const handleConfirm = async () => {
    const payload = {
      inputValue: options.input ? inputValue.trim() : undefined,
      selectValue: options.select ? selectValue : undefined,
    };

    if (options.onConfirm) {
      setLoading(true);
      try {
        await options.onConfirm(payload);
        close({ confirmed: true, ...payload });
      } catch {
        // Keep dialog open so user sees toast error or can retry
      } finally {
        setLoading(false);
      }
      return;
    }

    close({ confirmed: true, ...payload });
  };

  const handleCancel = () => {
    if (loading) return;
    close({ confirmed: false });
  };

  const Icon =
    variant === "destructive"
      ? ShieldAlert
      : variant === "warning"
        ? AlertTriangle
        : Info;

  const iconClass =
    variant === "destructive"
      ? "text-destructive"
      : variant === "warning"
        ? "text-amber-500"
        : "text-primary";

  const confirmBtnVariant =
    variant === "destructive" ? "destructive" : "default";

  return (
    <AlertDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !loading) {
          handleCancel();
        }
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2">
            <Icon className={`h-5 w-5 shrink-0 ${iconClass}`} />
            <span>{options.title}</span>
          </AlertDialogTitle>
          {options.description && (
            <AlertDialogDescription asChild>
              <div className="text-sm text-muted-foreground">
                {options.description}
              </div>
            </AlertDialogDescription>
          )}
        </AlertDialogHeader>

        {(options.select || options.input) && (
          <div className="space-y-3 py-1">
            {options.select && (
              <div className="space-y-1.5">
                <Label>{options.select.label}</Label>
                <Select
                  value={selectValue}
                  onValueChange={setSelectValue}
                  disabled={loading}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {options.select.options.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {options.input && (
              <div className="space-y-1.5">
                <Label>
                  {options.input.label}
                  {options.input.required && (
                    <span className="ml-1 text-destructive">*</span>
                  )}
                </Label>
                <Input
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  placeholder={options.input.placeholder}
                  disabled={loading}
                />
              </div>
            )}
          </div>
        )}

        <AlertDialogFooter>
          {!options.hideCancel && (
            <AlertDialogCancel disabled={loading} onClick={handleCancel}>
              {options.cancelText ?? "Hủy"}
            </AlertDialogCancel>
          )}
          <Button
            type="button"
            variant={confirmBtnVariant}
            disabled={isConfirmDisabled}
            onClick={handleConfirm}
            className="gap-1.5"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            {options.confirmText ?? "Xác nhận"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
