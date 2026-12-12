# 上传到 GitHub

> 三条路：网页上传（最省事）、命令行 git（推荐，能持续更新）、SSH（不想每次登录）。
> git 命令三端通用（PowerShell / bash / zsh 一样）；只有平台专属操作单独标注。仓库名示例 `yos-memory`。

## 〇、先决条件

- 一个 GitHub 账号（邮箱验证过）。
- 方案 A 不需要装任何东西；方案 B 需要 Git。
- Windows 上没装 Git 也能用便携版：解压后把 `<解压目录>\PortableGit\cmd` 加进 PATH，或直接用全路径 `<解压目录>\cmd\git.exe`。macOS 用 `xcode-select --install` 或 `brew install git`；Linux 用包管理器装 `git`。

检查：

```sh
git --version
git config --global user.name
git config --global user.email
```

没配就先配（名字和邮箱会写进每个 commit，**别用真名如果不想公开**）：

```sh
git config --global user.name "your-github-name"
git config --global user.email "you@example.com"
```

## 一、方案 A：网页上传（适合一次性、文件不多）

1. 打开 <https://github.com/new>。
2. **Repository name** 填 `yos-memory`；选 Public / Private；**不要**勾 "Add a README file"（本地已有）。
3. 点 **Create repository**。
4. 在新仓库页点 **Add file → Upload files**，把整个文件夹拖进去（保留目录结构）。
5. 填提交信息 → **Commit changes**。

限制：浏览器一次最多 100 个文件、单文件 25 MB；空目录不会被上传。文件多了还是用 git。

## 二、方案 B：命令行 git（推荐）

### 1. 在仓库目录初始化

```sh
cd <仓库目录>
git init -b main
git add .
git status --short          # 先看清要提交什么
git commit -m "init: YOS memory system template"
```

### 2. 在 GitHub 建空仓库

<https://github.com/new> → 名字 `yos-memory` → **不要**初始化 README / .gitignore / license → Create。

### 3. 关联远程并推送

```sh
git remote add origin https://github.com/<你的用户名>/yos-memory.git
git push -u origin main
```

第一次 push 会要求认证，二选一：

**① Git 凭据管理器（最简单）**：弹出浏览器窗口 → 登录 GitHub → 授权。之后自动记住。

**② 个人访问令牌 PAT**：GitHub 已不支持用账号密码 push。

1. 头像 → Settings → Developer settings → Personal access tokens。
2. 选 **Fine-grained tokens**（推荐）或 Tokens (classic)。
3. 权限：`Contents: Read and write`（fine-grained）或勾 `repo`（classic）。
4. 生成后复制 `github_pat_...` / `ghp_...`，**只显示一次**。
5. push 时用户名填 GitHub 用户名，密码粘贴 token。

```sh
# 可选：先把 token 存进凭据管理器，避免每次输入
git config --global credential.helper manager     # Windows
git config --global credential.helper osxkeychain # macOS
# Linux 用 libsecret 或 store，按发行版装
```

### 4. 之后更新

```sh
git add .
git commit -m "docs: 补充自测说明"
git push
```

## 三、方案 C：SSH（不想每次走浏览器）

```sh
ssh-keygen -t ed25519 -C "you@example.com"     # 一路回车，默认路径
cat ~/.ssh/id_ed25519.pub        # Windows: type %USERPROFILE%\.ssh\id_ed25519.pub
```

把输出的公钥贴到 GitHub → Settings → SSH and GPG keys → New SSH key。

```sh
ssh -T git@github.com                          # 看到 "Hi <user>!" 就成了
git remote set-url origin git@github.com:<你的用户名>/yos-memory.git
git push -u origin main
```

## 四、国内网络：连不上 github.com

现象：`Failed to connect to github.com port 443`、`Recv failure`、push 卡住。

```sh
# 走本地代理（端口改成你软件里的，Clash 常见 7890）
git config --global http.proxy  http://127.0.0.1:7890
git config --global https.proxy http://127.0.0.1:7890

# 取消
git config --global --unset http.proxy
git config --global --unset https.proxy
```

`api.github.com` 能通但 `github.com` 超时，多半是代理只代理了部分域名，或 DNS 污染——开 TUN 模式 / 全局代理再试。别把代理地址写进仓库文件。

## 五、常见报错

| 报错 | 原因 | 修法 |
|---|---|---|
| `remote origin already exists` | 重复 add | `git remote set-url origin <url>` |
| `src refspec main does not match any` | 还没有 commit | 先 `git add .` + `git commit` |
| `Support for password authentication was removed` | 用了账号密码 | 改用 PAT 或凭据管理器 |
| `403 Permission denied` | token 权限不够 / 缓存了旧密码 | 重新生成 token；Windows 凭据管理器里删掉旧条目 |
| `failed to push some refs` | 远程有本地没有的提交 | `git pull --rebase origin main` 再 push |
| `push declined ... secret scanning` | 提交里含 token | 删掉、轮换 token，再改写历史 |
| `Filename too long` | Windows 路径长度限制 | `git config --global core.longpaths true` |

## 六、推送前的最后三步

```sh
python3 scripts/privacy_scan.py --root .   # 机器扫；Windows: py -3 scripts\privacy_scan.py --root .
git status --short                   # 人看：有没有不该进的文件
git diff --cached --stat             # 看体积，别把 _bak 或大文件带进去
```

`.gitignore` 已经排除了 `_bak/`、日志、`config.json`、凭据文件。**别用 `git add -f` 强行加。**

## 七、建完仓库再做的几件事

- 加一句项目简介（About → Description）和 topics：`ai` `memory` `context-engineering` `cross-platform`。
- README 首屏放一张截图或一段 ASCII 结构图，比长文有效。
- 选一个 license（本仓库：代码 MIT、文档 CC BY 4.0，见根目录 `LICENSE` / `LICENSE-docs.txt`）。
- 如果是私有仓库又想让人看：Settings → 最下面 Danger Zone → Change visibility。

## 参考

- [GitHub Docs：将本地托管代码添加到 GitHub](https://docs.github.com/zh/migrations/importing-source-code/using-the-command-line-to-import-source-code/adding-locally-hosted-code-to-github)
- [GitHub Docs：管理个人访问令牌](https://docs.github.com/zh/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens)
- [GitHub Docs：创建新仓库](https://docs.github.com/zh/repositories/creating-and-managing-repositories/creating-a-new-repository)
