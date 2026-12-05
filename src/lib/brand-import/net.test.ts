/**
 * Brand Import SSRF guard tests.
 *   npx tsx --test src/lib/brand-import/net.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { expandIPv6, FetchBlocked, isBlockedIp, normalizeInputUrl, resolvePublic, safeFetch } from "./net";

const BLOCKED = [
  // IPv4 private / special
  "0.0.0.0", "0.1.2.3", "10.0.0.1", "10.255.255.255", "100.64.0.1", "100.127.255.254", "127.0.0.1", "127.1.2.3",
  "169.254.169.254", // AWS / GCP / Azure metadata
  "169.254.0.1", "172.16.0.1", "172.31.255.255", "192.0.0.192", "192.0.2.10", "192.88.99.1", "192.168.1.1",
  "198.18.0.1", "198.19.255.255", "198.51.100.7", "203.0.113.9", "224.0.0.1", "239.255.255.250", "240.0.0.1", "255.255.255.255",
  // IPv6
  "::", "::1", "[::1]", "fe80::1", "fe80::1%eth0", "febf::1", "fec0::1", "fc00::1", "fd00:ec2::254", "fdff:ffff::1", "ff02::1",
  "::ffff:127.0.0.1", "::ffff:169.254.169.254", "::ffff:10.0.0.1", "::ffff:7f00:1", "::127.0.0.1",
  "64:ff9b::7f00:1", "64:ff9b::10.0.0.1", "64:ff9b:1::1", "2002:7f00:1::1", "2002:a9fe:a9fe::1", "2001:db8::1", "2001::1", "100::1",
  // garbage is blocked, never allowed
  "not-an-ip", "1.2.3", "999.1.1.1", "::g", "1:2:3:4:5:6:7:8:9",
];
const ALLOWED = ["1.1.1.1", "8.8.8.8", "93.184.216.34", "104.16.132.229", "172.15.255.255", "172.32.0.1", "100.63.255.255", "100.128.0.1", "192.169.0.1", "2606:4700:4700::1111", "2001:4860:4860::8888", "::ffff:8.8.8.8", "64:ff9b::808:808", "2a00:1450:4001:80b::200e"];

test("blocks private, loopback, link-local, metadata, CGNAT, multicast and reserved ranges (IPv4 + IPv6)", () => {
  for (const ip of BLOCKED) assert.equal(isBlockedIp(ip), true, `${ip} should be blocked`);
});

test("allows public addresses", () => {
  for (const ip of ALLOWED) assert.equal(isBlockedIp(ip), false, `${ip} should be allowed`);
});

test("expands IPv6 forms", () => {
  assert.deepEqual(expandIPv6("::1"), [0, 0, 0, 0, 0, 0, 0, 1]);
  assert.deepEqual(expandIPv6("::ffff:127.0.0.1"), [0, 0, 0, 0, 0, 0xffff, 0x7f00, 1]);
  assert.deepEqual(expandIPv6("2001:db8::1"), [0x2001, 0xdb8, 0, 0, 0, 0, 0, 1]);
  assert.equal(expandIPv6("1::2::3"), null);
});

test("rejects non-http schemes, credentials, odd ports and internal hostnames", () => {
  const bad = ["file:///etc/passwd", "ftp://example.com", "gopher://example.com", "javascript:alert(1)", "http://user:pass@example.com", "http://example.com:22", "http://example.com:6379", "http://localhost", "http://foo.localhost", "http://metadata.google.internal", "http://printer.local", "http://intranet", "http://127.0.0.1", "http://[::1]/", "http://169.254.169.254/latest/meta-data/", "http://0x7f.0.0.1", "http://2130706433"];
  for (const u of bad) assert.throws(() => normalizeInputUrl(u), FetchBlocked, u);
  assert.equal(normalizeInputUrl("example.com").toString(), "https://example.com/");
  assert.equal(normalizeInputUrl("http://example.com:80/x").protocol, "http:");
});

test("DNS: refuses a hostname if ANY resolved address is private (rebinding / split answers)", async () => {
  const fake = (answers: string[]) => (async () => answers.map((address) => ({ address, family: address.includes(":") ? 6 : 4 }))) as never;
  await assert.rejects(resolvePublic("evil.example", fake(["127.0.0.1"])), FetchBlocked);
  await assert.rejects(resolvePublic("evil.example", fake(["93.184.216.34", "10.0.0.5"])), FetchBlocked);
  await assert.rejects(resolvePublic("evil.example", fake(["::ffff:169.254.169.254"])), FetchBlocked);
  await assert.rejects(resolvePublic("evil.example", fake([])), FetchBlocked);
  const ok = await resolvePublic("good.example", fake(["93.184.216.34"]));
  assert.equal(ok.address, "93.184.216.34");
});

test("safeFetch never connects to a private address, even via a public-looking name", async () => {
  const toLoopback = (async () => [{ address: "127.0.0.1", family: 4 }]) as never;
  await assert.rejects(safeFetch("https://totally-public.example/", { accept: ["text/html"] }, toLoopback), (e: unknown) => e instanceof FetchBlocked && e.code === "blocked_address");
  await assert.rejects(safeFetch("http://169.254.169.254/latest/meta-data/", { accept: ["text/html"] }), (e: unknown) => e instanceof FetchBlocked && e.code === "blocked_address");
});
