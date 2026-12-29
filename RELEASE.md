# 发布 0.4.0 测试版

1. 将源码放入名为 siyuan-review 的公开 GitHub 仓库根目录，保留 .github/workflows/package.yml。请勿上传工作空间、审阅记录或本地配置。
2. 在源码根目录运行 node prepare.cjs OWNER/siyuan-review，OWNER 替换为仓库所有者。核对并提交 plugin.json 中的 author 和 url。
3. 在 GitHub Actions 里手动运行 Build SiYuan package，下载 release-files 并解压一层，取出 package.zip。
4. 在独立测试工作空间安装 package.zip。验证中文输入、连续退格、接受和拒绝、批注、开关面板、重启后恢复、原文冲突和禁用后恢复编辑。以测试文档检查格式是否保留。
5. 通过后创建 v0.4.0 Release，附上 package.zip，说明测试范围。提交集市前确认它是 Latest Release，核对仓库名没有与已有插件重名。
6. 按 [思源集市规则](https://github.com/siyuan-note/bazaar) 在 plugins.txt 增加一行 OWNER/siyuan-review，按模板提交 PR。

本版沿用 0.3.2 的编辑逻辑，新增双语文档、MIT 许可证、发布流程及插件信息。界面为中文。
