import React, { useState } from "react";

import { GuestAccount } from "../../src/guest/GuestAccount";
import { GuestHome } from "../../src/guest/GuestHome";
import { GuestLearn } from "../../src/guest/GuestLearn";
import { GuestPlans } from "../../src/guest/GuestPlans";
import { GuestQuran } from "../../src/guest/GuestQuran";
import { GuestSearch } from "../../src/guest/GuestSearch";
import { GuestShell, type GuestTab } from "../../src/guest/GuestShell";
import { useI18n } from "../../src/i18n";

export default function GuestStart() {
  const { t } = useI18n();
  const [tab, setTab] = useState<GuestTab>("explore");
  const [plansOpen, setPlansOpen] = useState(false);
  const [quranLesson, setQuranLesson] = useState(false);
  const [lessonMenu, setLessonMenu] = useState<React.ReactNode>(null);
  const title =
    plansOpen || tab === "search" || tab === "explore"
      ? undefined
      : tab === "learn"
        ? t("guest.learn_title")
        : tab === "quran"
          ? t("guest.quran_title")
          : tab === "account"
            ? t("guest.account_title")
            : undefined;

  return (
    <GuestShell
      tab={tab}
      onTab={(next) => {
        setPlansOpen(false);
        setQuranLesson(false);
        setTab(next);
      }}
      title={quranLesson ? undefined : title}
      explore={!plansOpen && tab === "explore"}
      search={!plansOpen && tab === "search"}
      lesson={quranLesson}
      lessonMenu={lessonMenu}
    >
      {plansOpen ? <GuestPlans onBack={() => setPlansOpen(false)} /> : null}
      {!plansOpen && tab === "explore" ? (
        <GuestHome
          onTab={(next) => {
            setPlansOpen(false);
            setTab(next);
          }}
          onPlans={() => setPlansOpen(true)}
        />
      ) : null}
      {!plansOpen && tab === "search" ? <GuestSearch /> : null}
      {!plansOpen && tab === "learn" ? <GuestLearn /> : null}
      {!plansOpen && tab === "quran" ? (
        <GuestQuran
          onLessonChange={setQuranLesson}
          onDock={setLessonMenu}
          onExitMain={() => {
            setQuranLesson(false);
            setLessonMenu(null);
            setTab("explore");
          }}
        />
      ) : null}
      {!plansOpen && tab === "account" ? <GuestAccount /> : null}
    </GuestShell>
  );
}
