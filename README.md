# vibehomepage

vibehomepage は、静的な HTML に Vanilla JavaScript で動的な要素を加えるホームページである。
HTML、CSS、JavaScript は変換せずに配信し、Node.js の標準ライブラリだけで HTTP サーバーを構成する。

開発指示は [AGENTS.md](AGENTS.md)、サーバーの設計は [docs/server-design.md](docs/server-design.md) に記載する。
現在は設計ドキュメントのみを配置しており、サーバー、公開用ファイル、ランタイムは未配置である。
以下は実装後に使用する導入・起動手順であり、ランタイムの配置だけではサーバーは起動できない。

## ランタイムの配置

初期採用バージョンは Node.js 26.13.0 LTS とする。
ランタイムは [Node.js 公式配布一覧](https://nodejs.org/download/release/v26.13.0/) から取得する。
初期の対象 OS は Windows とし、実行する PC の CPU アーキテクチャに応じて次の ZIP を選ぶ。

| 対象 | 配布物 |
| --- | --- |
| Windows x64 | `node-v26.13.0-win-x64.zip` |
| Windows ARM64 | `node-v26.13.0-win-arm64.zip` |

1. 対象の ZIP と、同じ配布一覧の `SHASUMS256.txt` を取得する。
2. PowerShell の `Get-FileHash -Algorithm SHA256 -LiteralPath <ZIPのパス>` で ZIP の SHA-256 を計算し、`SHASUMS256.txt` の対象ファイルの値と一致することを確認する。
3. ZIP を展開し、展開先ディレクトリの内容を `runtime/node/` に配置する。
   `runtime/node/node.exe` が存在することを確認し、配布物に含まれるライセンス類も保持する。
4. プロジェクトのルートで次のコマンドを実行し、`v26.13.0` が表示されることを確認する。

```powershell
.\runtime\node\node.exe --version
```

グローバルインストール、PATH の変更、npm による依存関係のインストールは不要である。
ランタイムを更新するときは、公式の LTS リリースと変更内容を確認し、配布物とチェックサムを再取得して動作を検証したうえで、この文書のバージョンと配布物名を更新する。
他の OS を対象に追加するときは、対応する公式配布物、配置方法、起動方法をこの文書に追加する。

## 起動と停止

サーバーの実装後、プロジェクトのルートで次のコマンドを実行する。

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
