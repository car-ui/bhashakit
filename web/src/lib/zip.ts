import JSZip from "jszip";

export async function downloadLanguagePackZip(
  files: { path: string; content: string }[],
  reportMd: string,
  zipName = "bhashakit-language-pack.zip",
): Promise<void> {
  const zip = new JSZip();
  for (const f of files) {
    zip.file(f.path, f.content);
  }
  zip.file("REPORT.md", reportMd);
  const blob = await zip.generateAsync({ type: "blob" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = zipName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
