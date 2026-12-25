const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const kioskDir = __dirname;
const stageDir = path.join(kioskDir, ".electron-stage");
const releaseDir = path.join(kioskDir, "release");
const electronDistDir = path.resolve(kioskDir, "../../node_modules/electron/dist");
const builderCli = path.resolve(kioskDir, "../../node_modules/electron-builder/cli.js");

// 1. Ensure fresh build of UI + Electron main
console.log("Step 1: Building Kiosk UI and Electron scripts...");
execFileSync(process.execPath, [path.join(kioskDir, "build-ui.js")], { stdio: "inherit", cwd: kioskDir });
execFileSync(
  process.execPath,
  [path.resolve(kioskDir, "../../node_modules/typescript/bin/tsc"), "-p", path.join(kioskDir, "tsconfig.electron.json")],
  { stdio: "inherit", cwd: kioskDir }
);
const hardwareOut = path.join(kioskDir, "dist-electron/hardware");
fs.mkdirSync(hardwareOut, { recursive: true });
fs.copyFileSync(path.join(kioskDir, "electron/hardware/spooler.ps1"), path.join(hardwareOut, "spooler.ps1"));

// 2. Stage clean self-contained app directory (no workspace symlinks)
console.log("Step 2: Staging self-contained Electron bundle...");
if (fs.existsSync(stageDir)) fs.rmSync(stageDir, { recursive: true, force: true });
fs.mkdirSync(stageDir, { recursive: true });
fs.cpSync(path.join(kioskDir, "dist"), path.join(stageDir, "dist"), { recursive: true });
fs.cpSync(path.join(kioskDir, "dist-electron"), path.join(stageDir, "dist-electron"), { recursive: true });

const pkg = JSON.parse(fs.readFileSync(path.join(kioskDir, "package.json"), "utf8"));
const stagePkg = {
  name: "printmart-kiosk",
  version: pkg.version || "1.0.0",
  description: pkg.description || "PrintMart Kiosk Terminal",
  author: pkg.author || "PrintMart",
  main: "dist-electron/main.js",
  private: true,
};
fs.writeFileSync(path.join(stageDir, "package.json"), JSON.stringify(stagePkg, null, 2));

const builderConfig = {
  appId: "com.printmart.kiosk",
  productName: "PrintmartKiosk",
  electronVersion: "34.5.8",
  electronDist: electronDistDir,
  npmRebuild: false,
  directories: {
    app: stageDir,
    output: releaseDir,
  },
  files: ["dist/**/*", "dist-electron/**/*", "package.json"],
  asarUnpack: ["dist-electron/hardware/spooler.ps1"],
  win: {
    target: ["dir"],
    executableName: "PrintmartKiosk",
    signAndEditExecutable: false,
  },
};
const cfgPath = path.join(stageDir, "electron-builder.json");
fs.writeFileSync(cfgPath, JSON.stringify(builderConfig, null, 2));

// 3. Package Windows Electron App
console.log("Step 3: Packaging Windows Electron app...");
try {
  execFileSync(process.execPath, [builderCli, "--win", "dir", "--config", cfgPath], {
    stdio: "inherit",
    cwd: kioskDir,
  });
  console.log("Windows Electron Kiosk packaged at:", path.join(releaseDir, "win-unpacked", "PrintmartKiosk.exe"));
} finally {
  fs.rmSync(stageDir, { recursive: true, force: true });
}
