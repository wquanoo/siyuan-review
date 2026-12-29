# SiYuan Review · 审阅与修订

[中文说明](README_zh_CN.md) · 0.4.0 Beta · SiYuan Desktop 3.9.1+ · Chinese interface · Tested mainly on Windows

Open the review dock to suggest changes directly in your notes. Deletions appear in red with a strikethrough. Insertions appear in green with an underline.

## Screenshots

**Inline edits** · Red strikethrough marks deleted text. Green underlining marks additions.

![A greeting and a question edited inline](track-changes.png)

**Review panel** · Jump to the original passage, resolve comments, and accept or reject each change.

![The review panel with a comment and a suggested edit awaiting review](review-panel.png)

## Installation and usage

Download **package.zip** from the [Releases page](https://github.com/wquanoo/siyuan-review/releases). In SiYuan Desktop, go to **Settings → Marketplace → Downloaded** and choose **Install local package**. Select the ZIP file and enable SiYuan Review. Back up important notes and try the plugin on a copy first.

Click the speech bubble with a check mark in the right dock to open the review panel.

1. **Review changes as you would in Microsoft Word.** Like Word’s Track Changes feature, the plugin lets you suggest edits and decide later which ones to keep.
2. **Edit directly in your note.** The panel opens in **修订** (Markup) mode. When you see **自动修订中** (Tracking changes), click a paragraph or heading and type, press Backspace, replace a selection, or paste a single line of text. The plugin groups adjacent edits so you can review separate changes individually.
3. **Compare versions.** Choose **改后** (Proposed) to see the text with all suggested changes applied, or **原文** (Original) to see the original wording.
4. **Review pending items.** Under **待处理** (Pending), choose **接受** (Accept) to apply an edit to the note or **拒绝** (Reject) to discard it. Choose **解决** (Resolve) to mark a comment as addressed. The text updates automatically when you accept or reject an edit. The item moves from **待处理** (Pending) to **已处理** (Reviewed), and its markup disappears from the note.
5. **Add a comment.** Select text and click **＋ 批注** (Add comment). If the selection overlaps a pending edit, accept or reject that edit first.
6. **Resume normal editing.** Close the panel to see the note without pending changes. Reopen it to see your saved suggestions and comments again.

## Limits and privacy

Work in one paragraph or heading at a time. The plugin supports common inline formatting such as bold, italics and links. Text may temporarily appear unformatted while you edit. If a replacement spans multiple styles, it inherits the style at the start of the selection.

Tracking does not support embedded content, block references, code blocks, tables, edits across paragraphs, line breaks or block operations. During review, avoid formatting commands and edits to the same text from other plugins or windows. Close the panel before making ordinary edits. There is no dedicated undo button for accepted changes.

The plugin stores original paragraphs, edits and comments in the workspace at `data/storage/petal/siyuan-review/reviews.json`. Resolved items remain there. Workspace sync may copy this file. The plugin uses SiYuan APIs and does not send notes to AI services.

## Credits

Developed with AI assistance. The review workflow was inspired by [MDXG Redline](https://github.com/oubakiou/mdxg-redline). This independent plugin is distributed under the [MIT License](LICENSE).
