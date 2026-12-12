import { createFileRoute } from "@tanstack/react-router";
import {
  StudioCosts,
  StudioCurriculum,
  StudioEditor,
  StudioGeneration,
  StudioLessons,
  StudioMedia,
  StudioProviders,
  StudioPublishedCatalog,
  StudioPublishing,
  StudioQuality,
  StudioQueue,
  StudioSchools,
  StudioSettings,
  StudioTemplates,
  StudioVisualTeaching,
  StudioVocabulary,
} from "@/components/study/StudioPages";
import {
  StudioCharacters,
  StudioIconLibrary,
  StudioMediaHub,
} from "@/components/study/AssetLibraryPages";
import { StudioMediaCompletion } from "@/components/study/StudioMediaCompletion";
import { StudioPronunciationLab } from "@/components/study/StudioPronunciationLab";
import { StudioArabicLibrary } from "@/components/study/StudioArabicLibrary";
import { StudioAudioStudio } from "@/components/study/StudioAudioStudio";
import { StudioImageJobs } from "@/components/study/StudioImageJobs";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";

function GameLabRedirect() {
  return (
    <div className="panel p-6 space-y-3" dir="rtl">
      <h1 className="text-xl font-bold">مختبر الألعاب</h1>
      <p className="text-sm text-muted-foreground">معاينة الألعاب التعليمية المضمّنة.</p>
      <Button asChild>
        <Link to="/study/h5p-demo">فتح المختبر</Link>
      </Button>
    </div>
  );
}

const map: Record<string, () => JSX.Element> = {
  curriculum: StudioCurriculum,
  generation: StudioGeneration,
  queue: StudioQueue,
  lessons: StudioLessons,
  "arabic-library": StudioArabicLibrary,
  "audio-studio": StudioAudioStudio,
  "image-jobs": StudioImageJobs,
  editor: StudioEditor,
  templates: StudioTemplates,
  games: StudioTemplates,
  "visual-teaching": StudioVisualTeaching,
  vocabulary: StudioVocabulary,
  "game-lab": GameLabRedirect,
  "import-game": () => <StudioMediaHub tab="h5p-admin" />,
  media: StudioMedia,
  icons: StudioIconLibrary,
  characters: StudioCharacters,
  images: () => <StudioMediaHub tab="images" />,
  "media-completion": StudioMediaCompletion,
  sounds: () => <StudioMediaHub tab="sounds" />,
  "pronunciation-lab": StudioPronunciationLab,
  "audio-review": StudioPronunciationLab,
  rewards: () => <StudioMediaHub tab="rewards" />,
  "h5p-admin": () => <StudioMediaHub tab="h5p-admin" />,
  quality: StudioQuality,
  publishing: () => <StudioPublishing mode="approved" />,
  review: () => <StudioPublishing mode="review" />,
  "review-silent": () => <StudioPublishing mode="silent" />,
  experimental: () => <StudioPublishing mode="holding" />,
  published: StudioPublishedCatalog,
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
