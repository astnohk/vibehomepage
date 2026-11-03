# vibehomepage

vibehomepage は、静的な HTML に Vanilla JavaScript で動的な要素を加えるホームページである。
HTML、CSS、JavaScript は変換せずに配信し、Node.js の標準ライブラリだけで HTTP サーバーを構成する。

開発指示は [AGENTS.md](AGENTS.md)、サーバーの設計は [docs/server-design.md](docs/server-design.md) に記載する。
文字と枠線の発光、配置、余白の再利用方法は [画面の表現と再利用](docs/ui-design.md) に記載する。
公開用ファイルは `public/`、配信サーバーは `server/server.mjs` に配置する。
ページは発光するタイトル、薄くぼかした英単語の背景、仮のメニューを並べたコンテンツ枠で構成する。
英単語は固定位置に配置し、再読み込みや時間の経過で移動しない。

## ランタイムの導入

Node.js 26.13.0 LTS の公式スタンドアローン配布物を `runtime/node/` に配置する。
バージョンは [.node-version](.node-version) で管理し、両方のスクリプトが同じ値を読み込む。
[Node.js 公式配布一覧](https://nodejs.org/download/release/v26.13.0/) から、Windows の CPU に対応する ZIP を自動で選ぶ。

| 対象 | 配布物 |
| --- | --- |
| Windows x64 | `node-v26.13.0-win-x64.zip` |
| Windows ARM64 | `node-v26.13.0-win-arm64.zip` |

x64 または ARM64 の Windows を対象とし、Node.js 26.13.0 が対応する OS で実行する。
プロジェクトへの書き込み権限と `https://nodejs.org/` への HTTPS 接続が必要であり、管理者権限は不要である。

### コマンドプロンプトで導入する

プロジェクトのルートで次のコマンドを実行する。

```bat
scripts\install-runtime.cmd
```

`.cmd` は Windows 標準の `curl.exe`、`certutil.exe`、`tar.exe` を使用し、PowerShell を呼び出さない。
必要なツールがない場合はエラーで終了する。

### PowerShell で導入する

Windows PowerShell 5.1 以降、または Windows 上の PowerShell 7 で次のコマンドを実行する。

```powershell
.\scripts\install-runtime.ps1
```

`.ps1` は PowerShell のダウンロード、ハッシュ計算、ZIP 展開機能を使用する。
実行ポリシーによって起動できない場合は、`.cmd` を使用する。
どちらもスクリプトの配置場所を基準に処理するため、別の作業ディレクトリから絶対パスを指定して実行できる。

### 配置結果を確認する

スクリプトは ZIP と `SHASUMS256.txt` を公式サイトから取得し、SHA-256 の一致を確認してから展開する。
展開した `node.exe --version` が指定したバージョンと一致した場合だけ、ライセンス類を含む配布物全体を `runtime/node/` へ移動する。
検証に失敗した場合は終了コード `1` で終了し、ランタイムとして配置しない。
正常終了の終了コードは `0` である。

プロジェクトのルートで次のコマンドを実行し、`v26.13.0` が表示されることを確認する。

```powershell
.\runtime\node\node.exe --version
```

グローバルインストール、PATH の変更、npm による依存関係のインストールは不要である。
`runtime/` は Git の管理対象から除外する。
既存の `runtime/node/` は上書きしないため、再導入する場合は既存のディレクトリを別の場所へ移してから実行する。

両方のスクリプトは `runtime/.install-node/` を作業領域として確保し、同時実行を防ぐ。
通常の終了時には作業領域を削除する。
強制終了などで作業領域が残った場合は、別の導入処理が動いていないことを確認してから `runtime/.install-node/` を削除し、再実行する。

更新時は公式の LTS リリースと変更内容を確認し、`.node-version` と、この文書および設計書のバージョンと配布物名を更新する。
その後、既存のランタイムを退避し、再導入と動作確認を行う。

Linux でも公式のスタンドアローン配布物を直接配置して実行でき、Docker は必須ではない。
Linux を対象に追加するときは、CPU とディストリビューションの要件に合う配布物を選び、導入・起動手順を追加する。

## 起動と停止

ランタイムの導入後、プロジェクトのルートで次のコマンドを実行する。

```powershell
.\runtime\node\node.exe .\server\server.mjs
```

起動完了の表示を確認し、ブラウザーで [http://127.0.0.1:8000/](http://127.0.0.1:8000/) を開く。
ポートを変更する場合は、起動前に `PORT` 環境変数を指定する。

```powershell
$env:PORT = "8080"
.\runtime\node\node.exe .\server\server.mjs
```

停止するときは、サーバーを起動した端末で `Ctrl+C` を押す。
起動失敗時にはエラーを表示して終了し、指定したポートが使用中でも別のポートへ自動的に切り替えない。

## ライセンス

本プロジェクトのコードと文書は MIT License で提供する。
ライセンス全文と著作権表示は [LICENSE](LICENSE) に記載する。

導入スクリプトで取得する Node.js と、その配布物に含まれる第三者のソフトウェアには、それぞれのライセンスが適用される。
ランタイムを再配布する場合は、`runtime/node/` に含まれる `LICENSE` などのライセンス類も保持する。
