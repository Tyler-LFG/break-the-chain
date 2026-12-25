# 扯断区块链

[English](README.md) | **简体中文**

一条可以用手扯断的区块链。抓住一个区块往下拽，直到链环崩开，再看看里面的钱怎么样了。

**[打开玩一下](https://tyler-lfg.github.io/break-the-chain/?lang=zh)**（鼠标、手指、键盘都可以）

![区块像铁链一样从页面顶端垂下来。鼠标扯下三块，里面的付款散落出来，又被新的区块重新打包。](docs/play-zh.webp)

## 它在演示什么

刚出的区块有时会消失。两个人同时加了一个区块，其中一条分支胜出，另一条作废。这叫链重组，也是店家要等几个确认才发货的原因。

- 最新的区块轻轻一拽就掉。每多一个确认，上面的链环就更结实一些，到第七个就再也扯不下来。“七”是这个页面自己定的，真实的链各有各的规则。
- 点“制造分叉”可以看两条分支怎么竞争。它们并排生长，谁都可能赢，更长的那条就是主链。另一条还有机会追上来，落后两块就会掉下去。
- 作废区块里的付款会回到等待队列，再被胜出的分支重新打包。
- 店里记了两本账。一本看到付款就加，所以有些付款被算了两遍。另一本只把还在链上的区块加起来，不用修正，自己就对了。

[会话密钥金库](https://github.com/Tyler-LFG/session-key-vault)用的就是第二种记账方式，那是一套包含合约、服务端和网页的完整支付系统。

## 怎么做的

文字和按钮由 React 负责。链条画在 canvas 上，用的是专门为这个页面写的小型物理引擎。除了 React 和一个字体，运行时不依赖别的库。

| 文件 | 作用 |
| --- | --- |
| [`src/chain.ts`](src/chain.ts) | 区块链和账本，全是纯函数，不涉及画面 |
| [`src/physics.ts`](src/physics.ts) | 垂下来的链条：区块、链环，以及链环什么时候断 |
| [`src/game.ts`](src/game.ts) | 把上面两部分接起来，并负责计时 |
| [`src/draw.ts`](src/draw.ts) | 画一帧 |
| [`src/stage.tsx`](src/stage.tsx) | 鼠标、触摸、屏幕尺寸和逐帧循环 |

**链环为什么会在那一刻断。** 引擎用的是 [XPBD](https://matthias-research.github.io/pages/publications/XPBD.pdf)，这种方法在模拟弹簧的同时，还能算出每根弹簧受了多大的力。力超过链环的强度，它就断，没有预先写好的断裂动画。每帧分十二小步计算，所以使劲乱晃也不会散架。

**触摸。** 手指按在区块上是拽区块，按在别处是滚动页面。

**不用鼠标。** “帮我扯断”和用手拽效果一样。每次断开，以及每场竞争的开始和结果，读屏软件都会念出来。如果系统设置了减少动态效果，链条就不再晃动。

## 运行

需要先装 [pnpm](https://pnpm.io/installation)，它会自动下载合适的 Node.js 版本。

```bash
git clone https://github.com/Tyler-LFG/break-the-chain.git
```
```bash
cd break-the-chain && pnpm install
```
```bash
pnpm dev
```

## 测试

```bash
pnpm test
```
```bash
pnpm exec playwright install chromium && pnpm test:e2e
```

第一条检查链和物理部分，包括在上万次随机操作里，没有一笔付款丢失或重复。第二条在真实浏览器里拖动区块。测试自己拨动页面的时钟，所以电脑快慢不影响结果。

## 许可

[MIT](LICENSE)
