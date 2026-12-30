import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const appSource = await readFile(new URL("../src/App.tsx", import.meta.url), "utf8");
const emailPageSource = await readFile(new URL("../src/pages/admin/foundation/EmailManagementPage.tsx", import.meta.url), "utf8");

test("admin email route renders the provider-aware EmailManagementPage", () => {
  assert.match(appSource, /lazy\(\(\)\s*=>\s*import\("@\/pages\/admin\/foundation\/EmailManagementPage"\)/);
  assert.match(appSource, /path="settings\/email"\s+element=\{<EmailManagementPage\s*\/>\}/);
  assert.match(emailPageSource, /<CardTitle>Email Provider Configuration<\/CardTitle>/);
  assert.match(emailPageSource, /<option value="resend">Resend<\/option>/);
  assert.match(emailPageSource, /<option value="gmail-smtp">Gmail SMTP<\/option>/);
});

test("page displays API-selected adapter and saves the selected provider", () => {
  assert.match(emailPageSource, /Active Adapter[\s\S]{0,220}provider\?\.provider/);
  assert.match(emailPageSource, /api\("\/email\/admin\/provider",\s*\{\s*method:\s*"PUT",\s*json:\s*providerForm\s*\}\)/);
  assert.match(emailPageSource, /Save provider selection before testing delivery/);
});
