import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Logo } from "@/components/Logo";
import { changePassword } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "sonner";
import { AlertCircle, Eye, EyeOff, Loader2, ShieldAlert } from "lucide-react";

/* Full-screen security gate: rendered while the signed-in admin still uses
 * the seeded default password. Blocks the entire app until the password is
 * replaced — the backend flags the account via must_change_password. */
export default function MustChangePasswordGate() {
  const { mustChangePassword, setMustChangePassword } = useAuth();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!mustChangePassword) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (next.length < 8 || !/[A-Za-z]/.test(next) || !/[0-9]/.test(next)) {
      setError("New password must be at least 8 characters with letters and numbers");
      return;
    }
    if (next !== confirm) {
      setError("The two new passwords do not match");
      return;
    }
    setBusy(true);
    try {
      await changePassword({ current_password: current, new_password: next });
      setMustChangePassword(false);
      toast.success("Admin password updated — welcome to Invenity.");
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : "Could not update the password. Check the current password and try again.";
      setError(message);
    } finally {
      setBusy(false);
    }
  };

  const eye = (
    <button
      type="button"
      onClick={() => setShow((s) => !s)}
      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
      aria-label={show ? "Hide password" : "Show password"}
    >
      {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
    </button>
  );

  return (
    <div className="fixed inset-0 z-[100] bg-background/95 backdrop-blur-sm flex items-center justify-center p-4">
      <Card className="max-w-md w-full p-8 glass elegant-shadow">
        <div className="text-center mb-6">
          <div className="flex justify-center mb-3">
            <Logo showText={false} size="lg" />
          </div>
          <div className="flex items-center justify-center gap-2 mb-1">
            <ShieldAlert className="h-5 w-5 text-amber-500" />
            <h1 className="text-xl font-bold gradient-text">Set a new admin password</h1>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            This account is still using the seeded default password. Choose a strong one to continue.
          </p>
        </div>

        {error && (
          <Alert variant="destructive" className="mb-4 border-destructive/40 bg-destructive/10">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription className="text-destructive font-medium">{error}</AlertDescription>
          </Alert>
        )}

        <form onSubmit={submit} className="space-y-4">
          <div>
            <Label htmlFor="gate-current">Current password</Label>
            <div className="relative mt-1.5">
              <Input
                id="gate-current"
                type={show ? "text" : "password"}
                value={current}
                onChange={(e) => setCurrent(e.target.value)}
                placeholder="Current password"
                required
                className="pr-10"
              />
              {eye}
            </div>
          </div>
          <div>
            <Label htmlFor="gate-next">New password</Label>
            <Input
              id="gate-next"
              type={show ? "text" : "password"}
              value={next}
              onChange={(e) => setNext(e.target.value)}
              placeholder="At least 8 characters, letters + numbers"
              required
              className="mt-1.5"
            />
          </div>
          <div>
            <Label htmlFor="gate-confirm">Confirm new password</Label>
            <Input
              id="gate-confirm"
              type={show ? "text" : "password"}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder="Repeat the new password"
              required
              className="mt-1.5"
            />
          </div>
          <Button type="submit" disabled={busy} className="w-full">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {busy ? "Updating..." : "Update password and continue"}
          </Button>
        </form>
      </Card>
    </div>
  );
}
