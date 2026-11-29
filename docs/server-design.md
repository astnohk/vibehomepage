# サーバー設計

## 採用構成

サーバーは Node.js の標準ライブラリだけで実装し、静的ファイルの配信と必要な HTTP 処理を担う。
ランタイムには Node.js 26.13.0 LTS の公式スタンドアローン配布物をプロジェクト内へ配置して使い、バージョンは `.node-version` で管理する。
Windows 用の導入スクリプトは `scripts/install-runtime.cmd` と `scripts/install-runtime.ps1` に置き、配布物・配置手順・起動コマンドは [README.md](../README.md) にまとめる。
静的配信と停止処理の実装は `server/server.mjs` に置く。

Node.js を選んだ理由は、標準ライブラリだけで HTTP 処理とファイル入出力を構成でき、ブラウザ側と同じ JavaScript で一貫してコードを追えるためである。
ビルド処理、パッケージ管理による依存導入、HTML／CSS／JavaScript の変換は行わず、公開用ファイルをそのまま返す。

## ディレクトリ構成

```text
vibehomepage/
├─ .gitignore
├─ .node-version
├─ AGENTS.md
├─ LICENSE
├─ README.md
├─ diary.md
├─ scripts/
│  ├─ install-runtime.cmd
│  └─ install-runtime.ps1
├─ docs/
│  ├─ server-design.md
│  └─ ui-design.md
├─ runtime/
│  └─ node/
│     ├─ node.exe
│     ├─ LICENSE
│     └─ …
├─ server/
│  └─ server.mjs
└─ public/
   ├─ index.html
   ├─ worlds.json
   ├─ css/
   │  └─ style.css
   ├─ js/
   │  └─ menu.js
   ├─ wave-boat/
   │  ├─ index.html
   │  ├─ wave-boat.css
   │  └─ wave-boat.js
   ├─ svm-plane/
   │  └─ main.js
   ├─ wave-field/
   │  ├─ index.html
   │  ├─ wave.css
   │  └─ wave.js
   ├─ orbit-lattice/
   │  └─ main.js
   ├─ automata-grid/
   │  ├─ index.html
   │  ├─ automata.css
   │  └─ automata.js
   └─ vector-drift/
      └─ main.js
```

`runtime/` は導入スクリプトが生成し、Git の管理対象から除外する（図では一部を省略しているが、公式配布物全体を保持する）。

静的ファイルの公開対象は `public/` のみとし、`server/`、`runtime/`、`docs/`、`.git/` など `public/` の外にあるファイルは配信しない。
将来サーバー側に保存領域を設ける場合も `public/` の外に置く。
公開ファイルは HTML、CSS、JavaScript、JSON で構成し、`public/js/menu.js` が `public/worlds.json` から展示項目を読み込む。

外部リポジトリを Git サブモジュールなどで組み込むときは、`public/` の直下にフォルダを配置する。
サブモジュール内の実体ファイルは `public/` 内に収まるためそのまま配信でき、サブモジュール内に作られる `.git` などのドット始まりファイルはパス検証で自動的に拒否される。

## 起動と設定

エントリーポイントは `server/server.mjs` とし、ES Modules を使う。
ファイル先頭に `"use strict";` を置き、変数宣言は `const` または `let` のみを使う。
`node:http`、`node:fs/promises`、`node:path`、`node:url`、`node:stream/promises` などの標準ライブラリを使う。

起動時の作業ディレクトリによって公開範囲が変わらないよう、公開ディレクトリの絶対パスはエントリーポイントの位置から算出する。
待ち受け先は `127.0.0.1`、既定ポートは `8000` とする。
環境変数 `PORT` が指定された場合は `1` から `65535` までの整数であることを検証し、不正な値やポート競合があればエラーを出して終了する。
待ち受け開始後に接続先 URL を標準出力へ表示する。

現在の構成はローカル開発を前提とする。
外部公開に必要な接続設定、TLS、認証、運用方針は、公開先と機能が決まった段階で別途設計する。

## リクエストの処理

リクエストは次の順序で処理する。

1. **URL 解析とパス検証**: パスとクエリを分離する。URL が `/` で始まらない場合、クエリを含む URL 内の `%` の直後が 16 進数 2 桁でない場合、パスの復号に失敗した場合、または復号後のパスに NUL・バックスラッシュ・`.`／`..`・ドット始まりのセグメントが含まれる場合は、`400 Bad Request` を返す。この検証は API 振り分けやメソッド判定より先に行うため、たとえば `/api/.hidden` や `/wave-field/.git` も `400 Bad Request` となる。
2. **API の振り分け**: パスが `/api` または `/api/` で始まる場合は API 処理へ渡す。現在は API を実装していないため `404 Not Found` を返す。
3. **メソッド制限**: 静的ファイルへの要求は `GET` と `HEAD` のみを受け付け、それ以外には `Allow: GET, HEAD` を添えて `405 Method Not Allowed` を返す。
4. **パス解決と拡張子確認**: `/` は `public/index.html` に対応させ、その他のディレクトリに対する一覧表示や暗黙のインデックス探索は行わない。`public/` と結合したパスは `path.relative()` で包含関係を確認し、公開範囲外となる場合や拡張子が未対応の場合は `404 Not Found` を返す。
5. **実体確認と配信**: `realpath()` で解決した実体パスも `public/` 内に収まることを確認してからファイルを開く（公開ディレクトリ内にシンボリックリンクやジャンクションを置かない運用とし、範囲外を指す場合は `400 Bad Request` を返す）。存在しない場合や通常ファイルでない場合は `404 Not Found` を返す。通常ファイルには `Content-Type` と `Content-Length` を付けてストリーム配信し、`HEAD` ではヘッダーのみ返す。

対応する拡張子と `Content-Type` は `server/server.mjs` の `types` で明示的に管理し、大文字と小文字は区別しない。

| 拡張子 | `Content-Type` |
| --- | --- |
| `.html` | `text/html; charset=utf-8` |
| `.css` | `text/css; charset=utf-8` |
| `.js` | `text/javascript; charset=utf-8` |
| `.json` | `application/json; charset=utf-8` |
| `.svg` | `image/svg+xml` |
| `.png` | `image/png` |
| `.jpg` | `image/jpeg` |
| `.webp` | `image/webp` |
| `.ico` | `image/x-icon` |

未対応の拡張子は `404 Not Found` となるため、`.jpeg` や `.mjs`、`.wasm` などを公開ファイルへ加える場合は先に `types` へ追加する。
エラー応答を含むすべての応答に `X-Content-Type-Options: nosniff` と `Cache-Control: no-store` を付け、`nosniff` でブラウザによる種別の推測を抑え、`no-store` で編集前の古いファイルがキャッシュから読まれるのを防ぐ。
ファイルはストリームで配信し、大きなファイルを丸ごとメモリへ読み込まない。

## エラーと停止

存在しないファイルには `404 Not Found`、不正なパスには `400 Bad Request`、予期しない内部エラーには `500 Internal Server Error` を返す。
エラー本文は短い固定文にとどめ、ローカルの絶対パスやスタックトレースは含めない。
内部エラーの詳細は端末へ出力して調査できるようにする。

応答の送出開始後に読み出しエラーが起きた場合は、別の HTTP 応答を重ねずその接続を閉じる。
ブラウザ側が接続を切った場合はファイルの読み出しも止め、ストリームとファイルハンドルを解放する。

`Ctrl+C` を受けると新規接続の受け付けを止め、処理中の応答が完了するまで最大 5 秒待ってから残った接続を閉じて終了する。

## API と保存機能の追加

API が必要になった段階で `/api/` 配下へ追加する。
ルートごとにメソッド、入力形式、入力サイズ上限、検証内容、応答形式、エラー時の挙動を定める。
ブラウザからは同一オリジンへ `fetch()` で接続し、初期構成では CORS を有効にしない。
更新系 API を追加するときは CORS だけに頼らず、送信元の検証を含む不正更新への対策も設計する。

並び順や設定などの保存方式はこの段階では固定しない。
ブラウザ単位で足りるか、複数端末で共有するか、同時更新があるかを機能ごとに見極めて決める。
サーバーへ保存する場合は、書き込み途中の失敗、更新競合、保存先と `public/` の分離もあわせて設計する。

## 実装時の確認

- プロジェクト内の Node.js だけで起動し、HTTP 経由でページを開ける。
- 作業ディレクトリを変えて起動しても、公開対象が `public/` から変わらない。
- `GET` と `HEAD`、`Content-Type`、キャッシュ制御、各エラー応答が設計どおりに返る。
- `public/` 直下に配置したサブディレクトリ配下のファイルを配信でき、サブディレクトリ内の `.git` などドット始まりファイルは `400 Bad Request` で拒否される。
- 符号化された区切り、親ディレクトリ参照、バックスラッシュ、公開範囲外へのリンクを通じて非公開ファイルを取得できない。
- ポート変更、不正な `PORT` 指定、ポート競合時の終了挙動を確認できる。
- 接続切断や読み出しエラーでサーバープロセス全体が異常終了しない。
- `Ctrl+C` で停止し、使用していたポートが解放される。

## 参照資料

- [Node.js 26.13.0 LTS のリリース情報](https://nodejs.org/en/blog/release/v26.13.0)
- [Node.js 26.13.0 の公式配布一覧](https://nodejs.org/download/release/v26.13.0/)
- [Node.js 26.13.0 の HTTP API](https://nodejs.org/docs/v26.13.0/api/http.html)
