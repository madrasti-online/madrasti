"""Project only the Studio extraction onto the known production lesson player.

The two student players are different and an ordinary three-way merge conflicts
inside the retired controls. Fail if this transform no longer exactly reproduces
the approved feature; never substitute the whole approved player for production.
"""

def compose_player(base: bytes, live: bytes, feature: bytes) -> bytes:
    def compose(raw: bytes) -> bytes:
        text = raw.decode("utf-8")
        target = feature.decode("utf-8")

        def drop(first, last):
            nonlocal text
            start = text.index(first)
            end = text.index(last, start)
            text = text[:start] + text[end:]

        def once(old, new):
            nonlocal text
            if text.count(old) != 1:
                raise ValueError(f"Player anchor changed: {old}")
            text = text.replace(old, new)

        once('createFileRoute, Link', 'createFileRoute, useRouterState')
        once('import { Switch } from "@/components/ui/switch";',
             'import { isStudioLesson, StudioLessonPreview } from "@/components/study/StudioLessonPreview";\n'
             'import { studioQueueExit } from "@/lib/studio-review";')
        once("  component: LessonPlayerPage,", "  component: LessonPage,")
        before = '  const qs = new URLSearchParams(window.location.search);\n  const from = (qs.get("from") || "").toLowerCase();\n  const hw = qs.get("hw");'
        once(before, before.replace('  const from', '  const queueExit = studioQueueExit(qs);\n  if (queueExit) return queueExit;\n  const from'))
        drop('  if (from === "publishing") {\n', '  if (from === "studio"')
        drop("const PUBLISH_QUEUE_KEY =", "function LessonPlayerPage()")
        wrapper = target[target.index("function LessonPage()"):target.index("function LessonPlayerPage()")]
        once("function LessonPlayerPage()", wrapper + "function LessonPlayerPage()")
        if "  const ssSessionId" in text:  # approved student flow
            drop("  const publishCtx = useMemo(", "  const ssSessionId")
        else:
            drop("  const publishCtxUrl = useMemo(", "  const [previewBusy,")
        drop("  const [previewBusy,", "  const [lesson, setLesson]")
        if "  const lessonStatus = String(" in text:  # serving preview's status inference
            drop("  const lessonStatus = String(", "  const [steps,")
            once('        setInitialStatus((s) => s || String(data.status || ""));\n', "")
        drop("  useEffect(() => {\n    if (!publishCtx.active)", "  useEffect(() => {\n    void studyApi.lessons\n      .get(lessonId)")
        drop("  const publishPos =", "  return (")
        drop("        {publishCtx.active ? (", '        <div className="kid-topbar">')
        return text.encode("utf-8")

    if compose(base) != feature:
        raise ValueError("Approved player contains changes outside the verified Studio extraction")
    return compose(live)
