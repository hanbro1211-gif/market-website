import { build } from "esbuild";
await build({
  entryPoints: ["src/worker/private-media.ts"],
  outfile: "dist/private-worker.cjs",
  bundle: true,
  platform: "node",
  target: "node22",
  format: "cjs",
  packages: "external",
  plugins: [{
    name: "server-only-marker",
    setup(b) {
      b.onResolve({filter:/^server-only$/},()=>({path:"server-only",namespace:"worker-marker"}));
      b.onLoad({filter:/.*/,namespace:"worker-marker"},()=>({contents:"",loader:"js"}));
    }
  }]
});
