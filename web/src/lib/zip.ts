import JSZip from "jszip";

export const BHASHAKIT_CI_WORKFLOW = `name: BhashaKit Localization Check

on:
  pull_request:
    paths:
      - 'locales/**'

jobs:
  check-locales:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Check Hindi localization (meaning, numbers, placeholders)
        uses: car-ui/bhashakit@main
        with:
          source: 'locales/en.json'
          target: 'locales/hi.json'
          lang: 'hi'
          glossary: 'UPI,OTP'
          adaption_api_key: \${{ secrets.ADAPTION_API_KEY }}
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
