const fs = require("node:fs");
const meta = JSON.parse(fs.readFileSync("plugin.json", "utf8"));
const repo = process.argv[2] || process.env.GITHUB_REPOSITORY || "";
if (!/^[a-zA-Z0-9-]+\/siyuan-review$/.test(repo)) throw Error("Expected OWNER/siyuan-review");
meta.author = repo.split("/")[0];
meta.url = "https://github.com/" + repo;
fs.writeFileSync("plugin.json", JSON.stringify(meta, null, 2) + "\n");
