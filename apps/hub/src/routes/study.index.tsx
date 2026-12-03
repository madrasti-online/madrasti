import { createFileRoute, Link } from "@tanstack/react-router";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/study/")({
  component: StudyHome,
});

function StudyHome() {
  return (
    <div className="mx-auto flex min-h-[70vh] max-w-lg flex-col items-center justify-center gap-4 p-8 text-center">
      <Lock className="h-10 w-10 text-muted-foreground" />
      <h1 className="text-2xl font-bold">لوحة تعلم الطالب</h1>
      <p className="text-sm text-muted-foreground">
        واجهة الطالب على الويب مقفلة حالياً. التكامل مع تطبيق الجوال مرحلة متابعة إلزامية قبل الإطلاق العام.
      </p>
      <Button asChild variant="outline">
        <Link to="/study/creation">استوديو الإنشاء (للمختبرين)</Link>
      </Button>
    </div>
  );
}
