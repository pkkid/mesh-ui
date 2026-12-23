/**
 * Turns devices into local DNS records for a hosts file, dnsmasq or Pi-hole
 * (hosts format), or AdGuard Home (DNS rewrites). Pure functions with no Node
 * or DOM imports; `device.export` (commands/device.ts) feeds them the device
 * list, so the UI, CLI and MCP share one implementation.
 */
import type * as M from "./model";

export const DNS_FORMATS = ["hosts", "dnsmasq", "adguard"] as const;
export type DnsFormat = (typeof DNS_FORMATS)[number];

export type DnsRecord = { name: string; fqdn: string; ip: string };

/** A DNS label per RFC 1123: lowercase letters, digits and inner hyphens, at most 63 characters. */
export function dnsLabel(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['\u2019]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 63)
    .replace(/-+$/g, "");
}

/** Devices with an IPv4 address and a usable name, one record each. Names that collide get -2, -3 and so on. */
export function dnsRecords(devices: readonly M.Device[], domain: string | null): DnsRecord[] {
  const taken = new Map<string, number>();
  const out: DnsRecord[] = [];
  for (const d of devices) {
    if (!d.ipv4) continue;
    const label = dnsLabel(d.name) || dnsLabel(d.hostname ?? "");
    if (!label) continue;
    const n = (taken.get(label) ?? 0) + 1;
    taken.set(label, n);
    const name = n === 1 ? label : `${label.slice(0, 60)}-${n}`;
    out.push({ name, fqdn: domain ? `${name}.${domain}` : name, ip: d.ipv4 });
  }
  return out;
}

function ipKey(ip: string): number {
  return ip.split(".").reduce((n, part) => n * 256 + Number(part), 0);
}

/** The records as text in the chosen format, sorted by IP. `network` only appears in a comment. */
export function formatDnsRecords(records: readonly DnsRecord[], format: DnsFormat, domain: string | null, network: string | null): string {
  const rows = [...records].sort((a, b) => ipKey(a.ip) - ipKey(b.ip) || a.name.localeCompare(b.name));
  if (format === "adguard") {
    return `${JSON.stringify(rows.map((r) => ({ domain: r.fqdn, answer: r.ip })), null, 2)}\n`;
  }
  const head = [`# eero devices${network ? ` on ${network}` : ""}, from Mesh UI`, "# Offline devices are left out: their last IP may have moved."];
  const lines =
    format === "dnsmasq"
      ? rows.map((r) => `host-record=${r.fqdn},${r.ip}`)
      : rows.map((r) => `${r.ip} ${domain ? `${r.fqdn} ${r.name}` : r.name}`);
  return `${[...head, ...lines].join("\n")}\n`;
}
