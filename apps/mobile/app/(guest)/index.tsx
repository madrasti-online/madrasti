import React, { useState } from "react";

import { GuestAccount } from "../../src/guest/GuestAccount";
import { GuestHome } from "../../src/guest/GuestHome";
import { GuestLearn } from "../../src/guest/GuestLearn";
import { GuestQuran } from "../../src/guest/GuestQuran";
import { GuestSearch } from "../../src/guest/GuestSearch";
import { GuestShell, type GuestTab } from "../../src/guest/GuestShell";
import { useI18n } from "../../src/i18n";

export default function GuestStart() {
  const { t } = useI18n();
  const [tab, setTab] = useState<GuestTab>("explore");
  const title =
    tab === "search"
      ? t("guest.search_title")
      : tab === "learn"
        ? t("guest.learn_title")
        : tab === "quran"
          ? t("guest.quran_title")
          : tab === "account"
            ? t("guest.account_title")
            : undefined;

  return (
    <GuestShell tab={tab} onTab={setTab} title={title}>
      {tab === "explore" ? <GuestHome onTab={setTab} /> : null}
      {tab === "search" ? <GuestSearch /> : null}
      {tab === "learn" ? <GuestLearn /> : null}
      {tab === "quran" ? <GuestQuran /> : null}
      {tab === "account" ? <GuestAccount /> : null}
    </GuestShell>
  );
}
