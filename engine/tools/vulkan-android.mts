// The Vulkan route's checks on an Android device (r-hw-vulkan on the 7735HS: Awai OS, Android 17, Mesa RADV), from the
// x86_64 Linux build host it is attached to over adb (gad). A test client, not on the engine path. The images are the
// same x86_64 route B2 builds as on Linux (vulkan-build.mts): on Android, Amu's route B2 loads the vendor Vulkan HAL
// behind dlopen("libvulkan.so.1") (amu tools/b2/55-android.kotoba), so the images need no Android build of their own.
//
// Fail-closed device identity: before anything is copied, the device's serial (as sha256), ABI and image hash (the
// Android vbmeta digest) must equal the owned-device inventory's row (network-awai/awai-os
// android/desktop/pc-ab-device/osdk/device-inventory.json, AWAI-3379), and the row must be eligible (reachable, all
// three read). Nothing is flashed or installed: files go to one directory under /data/local/tmp, removed afterwards.
import { spawnSync, type SpawnSyncReturns } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { basename } from "node:path";

/** a run of an image: exit status, stdout, stderr, wall time */
export type Exec = { status: number | null; stdout: string; stderr: string; wallNs: number };
export type Target = {
  kind: "local" | "android";
  /** run an image (a local path) with args; paths in args that were pushed are rewritten to the device's */
  exec(img: string, args: string[], timeoutMs?: number): Exec;
};

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
function fail(m: string): never { console.error(`android: ${m}`); process.exit(2); }

export function localTarget(env: Record<string, string>): Target {
  return {
    kind: "local",
    exec(img, args, timeoutMs = 1_800_000) {
      const t0 = process.hrtime.bigint();
      const z = spawnSync(img, args, { env, encoding: "utf8", timeout: timeoutMs });
      return { status: z.status, stdout: z.stdout, stderr: z.stderr, wallNs: Number(process.hrtime.bigint() - t0) };
    },
  };
}

/** the device facts read for the identity check and the record (no raw serial: its sha256 only) */
export type Identity = { serialSha256: string; abi: string; imageSha256: string; fingerprint: string; pageSize: number; kernel: string;
  cpu: string; memTotalKb: number; vulkanHal: string; selinux: string; user: string };

export class Android implements Target {
  kind = "android" as const;
  private map = new Map<string, string>();
  readonly serial: string; readonly dir: string; readonly env: Record<string, string>;
  constructor(serial: string, dir: string, env: Record<string, string>) {
    this.serial = serial; this.dir = dir; this.env = env;
    if (!/^\/data\/local\/tmp\/[A-Za-z0-9._-]+$/.test(dir)) fail(`the device directory must be one directory under /data/local/tmp: ${dir}`);
  }
  adb(args: string[], timeoutMs = 600_000): SpawnSyncReturns<string> {
    return spawnSync("adb", ["-s", this.serial, ...args], { encoding: "utf8", timeout: timeoutMs, maxBuffer: 1 << 28 });
  }
  /** a shell command on the device; its stdout (fails on a nonzero status unless ok) */
  sh(cmd: string, ok = false): string {
    const z = this.adb(["shell", cmd]);
    if (z.status !== 0 && !ok) fail(`adb shell ${cmd.slice(0, 80)}: ${z.status} ${z.stderr.slice(-300)}`);
    return z.stdout;
  }
  identity(): Identity {
    const p = (k: string) => this.sh(`getprop ${k}`).trim();
    const mem = /MemTotal:\s+(\d+)/.exec(this.sh("cat /proc/meminfo"))?.[1] ?? "0";
    return { serialSha256: sha(p("ro.serialno")), abi: p("ro.product.cpu.abi"), imageSha256: p("ro.boot.vbmeta.digest"),
      fingerprint: p("ro.build.fingerprint"), pageSize: Number(this.sh("getconf PAGESIZE").trim()), kernel: this.sh("uname -r").trim(),
      cpu: /model name\s*:\s*(.+)/.exec(this.sh("cat /proc/cpuinfo"))?.[1]?.trim() ?? "unknown", memTotalKb: Number(mem),
      vulkanHal: p("ro.hardware.vulkan"), selinux: this.sh("getenforce", true).trim(), user: this.sh("id -un").trim() };
  }
  /** fail closed unless the device is the inventory's eligible row deviceId */
  checkInventory(inventoryPath: string, deviceId: string): Identity {
    const inv = JSON.parse(readFileSync(inventoryPath, "utf8"));
    if (inv.schema !== "awai.device-inventory.v1") fail(`${inventoryPath} is not awai.device-inventory.v1`);
    const row = (inv.devices as any[]).find((d) => d.deviceId === deviceId) ?? fail(`no inventory row ${deviceId}`);
    const hex = /^[a-f0-9]{64}$/;
    if (!(row.kind === "android" && row.reachable && hex.test(row.serialSha256) && hex.test(row.imageSha256) && row.abi && row.pageSize > 0))
      fail(`inventory row ${deviceId} is not eligible for device acceptance`);
    const id = this.identity();
    const bad = [id.serialSha256 !== row.serialSha256 && "serial", id.abi !== row.abi && "abi", id.imageSha256 !== row.imageSha256 && "image hash",
      id.pageSize !== row.pageSize && "page size"].filter(Boolean);
    if (bad.length) fail(`the device does not match inventory row ${deviceId}: ${bad.join(", ")} (nothing was copied)`);
    return id;
  }
  /** copy a local file or directory into the device directory; later args naming it are rewritten */
  push(local: string, mode = "a+rX"): string {
    const remote = `${this.dir}/${basename(local)}`;
    const z = this.adb(["push", local, remote], 1_800_000);
    if (z.status !== 0) fail(`adb push ${local}: ${z.stderr.slice(-300)}`);
    this.sh(`chmod -R ${mode} ${remote}`);
    this.map.set(local, remote);
    return remote;
  }
  /** a file already on the device (the model), checked against its sha256 there */
  existing(local: string, remote: string, sha256: string) {
    const got = this.sh(`sha256sum ${remote}`).split(/\s+/)[0];
    if (got !== sha256) fail(`${remote} on the device has sha256 ${got}, not ${sha256}`);
    this.map.set(local, remote);
  }
  remote(p: string) { return this.map.get(p) ?? p; }
  envPrefix() { return Object.entries(this.env).map(([k, v]) => `${k}=${v}`).join(" "); }
  exec(img: string, args: string[], timeoutMs = 1_800_000): Exec {
    const r = this.map.get(img) ?? fail(`${img} was not pushed`);
    const t0 = process.hrtime.bigint();
    const z = this.adb(["shell", `cd ${this.dir} && ${this.envPrefix()} ${r} ${args.map((a) => this.remote(a)).join(" ")}`], timeoutMs);
    return { status: z.status, stdout: z.stdout, stderr: z.stderr, wallNs: Number(process.hrtime.bigint() - t0) };
  }
  /** start an image in the background on the device, its stderr to a log file there; the pid */
  start(img: string, args: string[], log: string): number {
    const r = this.map.get(img) ?? fail(`${img} was not pushed`);
    const out = this.sh(`cd ${this.dir} && (${this.envPrefix()} nohup ${r} ${args.map((a) => this.remote(a)).join(" ")} >/dev/null 2>${log} </dev/null & echo $!)`);
    const pid = Number(out.trim().split("\n").at(-1));
    if (!(pid > 0)) fail(`no pid for ${img}: ${out}`);
    return pid;
  }
  forward(localPort: number, devicePort: number) {
    const z = this.adb(["forward", `tcp:${localPort}`, `tcp:${devicePort}`]);
    if (z.status !== 0) fail(`adb forward: ${z.stderr}`);
  }
  unforward(localPort: number) { this.adb(["forward", "--remove", `tcp:${localPort}`]); }
  /** remove the device directory (nothing else on the device was written) */
  clean() { this.sh(`chmod -R u+rwx ${this.dir} 2>/dev/null; rm -rf ${this.dir}`, true); }
}

/** the Android options of a check: --android SERIAL --inventory PATH --device-id ID --device-dir DIR --device-model PATH */
export function androidOptions(opt: (k: string, d?: string) => string | undefined) {
  const serial = opt("android");
  if (!serial) return null;
  return { serial, inventory: opt("inventory") ?? fail("--inventory (device-inventory.json)"), deviceId: opt("device-id") ?? fail("--device-id"),
    dir: opt("device-dir", "/data/local/tmp/kusanagi-vk")!, model: opt("device-model") ?? fail("--device-model (the model's path on the device)") };
}
