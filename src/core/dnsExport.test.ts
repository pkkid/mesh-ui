import { describe, expect, it } from "vitest";
import { dnsLabel, dnsRecords, formatDnsRecords } from "./dnsExport";
import type * as M from "./model";

const dev = (name: string, ipv4: string | null, hostname: string | null = null) => ({ name, ipv4, hostname }) as M.Device;

describe("dnsLabel", () => {
  it("makes a valid host name", () => {
    expect(dnsLabel("Leo's iPad")).toBe("leos-ipad");
    expect(dnsLabel("Café  TV (Living Room)")).toBe("cafe-tv-living-room");
    expect(dnsLabel("ESP_3A9F21")).toBe("esp-3a9f21");
  });
  it("is empty when nothing usable is left, and never ends in a hyphen at 63", () => {
    expect(dnsLabel("***")).toBe("");
    const long = dnsLabel(`${"a".repeat(62)} b`);
    expect(long.length).toBeLessThanOrEqual(63);
    expect(long.endsWith("-")).toBe(false);
  });
});

describe("dnsRecords", () => {
  it("skips devices without an IPv4 or a usable name, falls back to the hostname, and numbers duplicates", () => {
    const rows = dnsRecords([dev("Printer", "192.168.4.20"), dev("Printer", "192.168.4.21"), dev("No IP", null), dev("!!!", "192.168.4.30", "NAS-1"), dev("???", "192.168.4.31")], "lan");
    expect(rows).toEqual([
      { name: "printer", fqdn: "printer.lan", ip: "192.168.4.20" },
      { name: "printer-2", fqdn: "printer-2.lan", ip: "192.168.4.21" },
      { name: "nas-1", fqdn: "nas-1.lan", ip: "192.168.4.30" },
    ]);
  });
});

describe("formatDnsRecords", () => {
  const rows = dnsRecords([dev("Zed", "192.168.4.100"), dev("Amp", "192.168.4.9")], "lan");
  it("writes a hosts file sorted by IP, numerically", () => {
    expect(formatDnsRecords(rows, "hosts", "lan", "Maple Street").split("\n").filter((l) => !l.startsWith("#") && l)).toEqual(["192.168.4.9 amp.lan amp", "192.168.4.100 zed.lan zed"]);
  });
  it("writes bare names in a hosts file when there is no domain", () => {
    const bare = dnsRecords([dev("Amp", "192.168.4.9")], null);
    expect(formatDnsRecords(bare, "hosts", null, null)).toContain("192.168.4.9 amp\n");
  });
  it("writes dnsmasq host-record lines", () => {
    expect(formatDnsRecords(rows, "dnsmasq", "lan", null)).toContain("host-record=amp.lan,192.168.4.9\n");
  });
  it("writes AdGuard Home rewrites as JSON", () => {
    expect(JSON.parse(formatDnsRecords(rows, "adguard", "lan", null))).toEqual([
      { domain: "amp.lan", answer: "192.168.4.9" },
      { domain: "zed.lan", answer: "192.168.4.100" },
    ]);
  });
});
