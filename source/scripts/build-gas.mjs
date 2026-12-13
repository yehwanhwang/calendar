// server/ 를 Apps Script 에 붙여 넣을 Code.gs 한 파일로 묶는다.
import { build } from 'esbuild';
import fs from 'node:fs';

const out = await build({
  entryPoints: ['server/gas-entry.js'],
  bundle: true,
  format: 'iife',
  globalName: 'CoupleCal',
  target: 'es2020',
  write: false,
  legalComments: 'none',
  charset: 'utf8',
});
const head = `// 부부 캘린더 서버 — 이 파일을 Apps Script 편집기의 Code.gs 에 통째로 붙여 넣는다.
// 직접 고치지 말고 server/ 를 고친 뒤 npm run build:gas 로 다시 만든다.
`;
const tail = `
function doPost(e) { return CoupleCal.doPost(e); }
function doGet(e) { return CoupleCal.doGet(e); }
function setup() { return CoupleCal.setup(); }
function onOpen() { return CoupleCal.onOpen(); }
function check() { return CoupleCal.check(); }
function migrateToCloudflare() { return CoupleCal.migrateToCloudflare(); }
function migrateMissing() { return CoupleCal.migrateMissing(); }
`;
fs.writeFileSync('apps-script/Code.gs', head + out.outputFiles[0].text + tail);
fs.writeFileSync(
  'apps-script/appsscript.json',
  JSON.stringify(
    {
      timeZone: 'Asia/Seoul',
      runtimeVersion: 'V8',
      exceptionLogging: 'STACKDRIVER',
      // 사진 일기: 드라이브 API 를 켜 둔다(편집기 '서비스 + → Drive API' 와 같다). 코드는 REST 로 부른다.
      dependencies: { enabledAdvancedServices: [{ userSymbol: 'Drive', serviceId: 'drive', version: 'v3' }] },
      webapp: { executeAs: 'USER_DEPLOYING', access: 'ANYONE_ANONYMOUS' },
      oauthScopes: [
        'https://www.googleapis.com/auth/spreadsheets.currentonly',
        'https://www.googleapis.com/auth/script.external_request',
        'https://www.googleapis.com/auth/script.container.ui',
        'https://www.googleapis.com/auth/drive.file',
      ],
    },
    null,
    2,
  ) + '\n',
);
console.log('apps-script/Code.gs', (fs.statSync('apps-script/Code.gs').size / 1024).toFixed(1), 'KB');
