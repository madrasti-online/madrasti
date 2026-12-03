import { createFileRoute } from "@tanstack/react-router";
import { Lock } from "lucide-react";

export const Route = createFileRoute("/study/library")({
  component: Locked,
});

function Locked() {
  return (
    <div className="grid min-h-[50vh] place-items-center p-8 text-center">
      <div>
        <Lock className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
        <h1 className="text-xl font-bold">مكتبة الدروس للمدارس</h1>
        <p className="mt-2 text-sm text-muted-foreground">مقفلة حتى تفعيل أسطح المدارس.</p>
      </div>
    </div>
  );
}
