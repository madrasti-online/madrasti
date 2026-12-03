import { createFileRoute } from "@tanstack/react-router";
import {
  StudioCosts,
  StudioCurriculum,
  StudioEditor,
  StudioGeneration,
  StudioLessons,
  StudioMedia,
  StudioProviders,
  StudioPublishing,
  StudioQuality,
  StudioQueue,
  StudioSchools,
  StudioSettings,
  StudioTemplates,
} from "@/components/study/StudioPages";

const map: Record<string, () => JSX.Element> = {
  curriculum: StudioCurriculum,
  generation: StudioGeneration,
  queue: StudioQueue,
  lessons: StudioLessons,
  editor: StudioEditor,
  templates: StudioTemplates,
  media: StudioMedia,
  quality: StudioQuality,
  publishing: StudioPublishing,
  schools: StudioSchools,
  providers: StudioProviders,
  costs: StudioCosts,
  settings: StudioSettings,
};

export const Route = createFileRoute("/study/creation/$section")({
  component: SectionPage,
});

function SectionPage() {
  const { section } = Route.useParams();
  const Comp = map[section];
  if (!Comp) {
    return <div className="panel p-6">القسم غير موجود: {section}</div>;
  }
  return <Comp />;
}
