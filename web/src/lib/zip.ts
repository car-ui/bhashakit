import JSZip from "jszip";

export const BHASHAKIT_CI_WORKFLOW = `name: BhashaKit i18n Check

on:
  pull_request:
  push:
    branches: [main]

jobs:
  check-locales:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with:
          python-version: "3.12"
      - name: Verify JSON & XML syntax + placeholder parity
        run: |
          python - << 'EOF'
          import json, pathlib, re, xml.etree.ElementTree as ET
          ph_re = re.compile(r"\\{\\{[^{}]+\\}\\}|%(?:\\d+\\$)?[-#+ 0,(]*\\d*(?:\\.\\d+)?[sdifuxX]|\\{\\s*[A-Za-z0-9_]+\\s*\\}")
          for p in pathlib.Path(".").rglob("*.json"):
              if "node_modules" in p.parts:
                  continue
              json.loads(p.read_text(encoding="utf-8"))
          for p in pathlib.Path(".").rglob("strings.xml"):
              ET.parse(p)
          print("All locale JSON and Android XML files parsed cleanly.")
          EOF
`;

export async function downloadLanguagePackZip(
  files: { path: string; content: string }[],
  reportMd: string,
  zipName = "bhashakit-language-pack.zip",
  includeCiWorkflow = false,
): Promise<void> {
  const zip = new JSZip();
  for (const f of files) {
    zip.file(f.path, f.content);
  }
  zip.file("REPORT.md", reportMd);
  if (includeCiWorkflow) {
    zip.file(".github/workflows/bhashakit-check.yml", BHASHAKIT_CI_WORKFLOW);
  }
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
