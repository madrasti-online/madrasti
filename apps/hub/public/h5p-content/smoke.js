(async () => {
  const paths = [
    "/h5p-content/sample-true-false",
    "/h5p-content/sample-blanks",
    "/h5p-content/sample-drag-text",
    "/h5p-content/sample-matching",
  ];
  const results = [];
  for (const path of paths) {
    const hjRes = await fetch(path + "/h5p.json");
    const hj = await hjRes.json();
    const cjRes = await fetch(path + "/content/content.json");
    const cj = await cjRes.json();
    const dep = (hj.preloadedDependencies || []).find((d) => d.machineName === hj.mainLibrary);
    const folder = hj.mainLibrary + "-" + dep.majorVersion + "." + dep.minorVersion;
    const libRes = await fetch(path + "/" + folder + "/library.json");
    results.push({
      path,
      h5pStatus: hjRes.status,
      main: hj.mainLibrary,
      contentStatus: cjRes.status,
      libraryStatus: libRes.status,
      title: hj.title,
    });
  }
  const host = document.createElement("div");
  host.id = "h5p-test-host";
  host.style.cssText =
    "position:fixed;inset:16px;z-index:99999;background:#fff;overflow:auto;border:3px solid #064e3b;padding:12px";
  document.body.appendChild(host);
  const mod = await import("/h5p-standalone/main.bundle.js");
  await new mod.H5P(host, {
    h5pJsonPath: "/h5p-content/sample-blanks",
    frameJs: "/h5p-standalone/frame.bundle.js",
    frameCss: "/h5p-standalone/styles/h5p.css",
  });
  await new Promise((r) => setTimeout(r, 2000));
  window.__H5P_SMOKE__ = {
    results,
    iframe: !!host.querySelector("iframe"),
    textSample: (host.innerText || "").slice(0, 300),
    htmlLen: host.innerHTML.length,
  };
  return window.__H5P_SMOKE__;
})();
