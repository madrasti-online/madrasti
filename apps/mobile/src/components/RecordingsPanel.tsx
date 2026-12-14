import React, {useEffect, useState} from "react";
import {Text, View} from "react-native";

import type { TeacherKind } from "../api/auth";
import { useI18n } from "../i18n";
import type { AppRole } from "../theme/colors";
import { useTheme } from "../theme/ThemeContext";
import {roleDashboard, openWebLink, type AgendaSession} from "../api/roleDashboard";
import {userMessageFromError} from "../api/client";
import {mediaUrl} from "../lib/mediaUrl";
import {Card, Empty, ListItem, Title} from "./ui";

export function RecordingsPanel({
  role,
  teacherKind,
  refreshKey = 0,
}: {
  role: AppRole;
  teacherKind?: TeacherKind | null;
  refreshKey?: number;
}) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const [rows,setRows] = useState<(AgendaSession & {recording_url:string})[] | null>(null);
  const [err,setErr] = useState("");
  useEffect(() => {
    let active = true;
    setRows(null);setErr("");
    const agendaRole = role === "teacher" && teacherKind === "private" ? "tutor" : role === "staff" ? "teacher" : role;
    void roleDashboard.recordings(agendaRole)
      .then(r=>{if(active)setRows(r);}).catch(e=>{if(active)setErr(userMessageFromError(e,"Could not load recordings."));});
    return () => {active=false;};
  },[role,teacherKind,refreshKey]);
  return <View style={{gap:10}}><Title>{t("more.recordings")}</Title>
    {err ? <Text style={{color:colors.rose}}>{err}</Text>:null}
    <Card>{rows?.map(r=><ListItem key={r.id} title={r.title} icon="camera"
      subtitle={[r.host_name,r.scheduled_start && new Date(r.scheduled_start).toLocaleDateString()].filter(Boolean).join(" · ")}
      onPress={()=>void openWebLink(mediaUrl(r.recording_url)).catch(e=>setErr(userMessageFromError(e,"Could not open recording.")))}/>)}
      {!rows?.length && !err ? <Empty text={rows ? "No lesson recordings available." : "Loading recordings…"}/>:null}</Card>
  </View>;
}
