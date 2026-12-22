const s = (n: number) => (n === 1 ? "" : "s");

export type Copy = (typeof copies)["en"];
export type Lang = keyof typeof copies;

export const copies = {
  en: {
    title: ["Break", "the chain"],
    lead: "Grab a block and pull. New ones come off easily. The deeper you go, the harder it gets.",
    waiting: "Waiting for a block",
    confirmations: (n: number) => `${n} confirmation${s(n)}`,
    final: "Final. It won't come off.",
    ledgers: "The shop keeps two ledgers",
    counting: "Adds every payment it sees",
    summing: "Adds up the blocks that are left",
    wrongBy: (n: number) => `$${n} too much`,
    right: "right",
    noBreak: "Break something and watch the two.",
    broke: (n: number) =>
      `The most you've pulled off at once is ${n} block${s(n)}. A shop that waits for ${n + 1} confirmations wouldn't have minded.`,
    announce: (n: number) => `${n} block${s(n)} came off. A longer branch is replacing ${n === 1 ? "it" : "them"}.`,
    send: "Send $5",
    yours: {
      waiting: "Your $5 is waiting for a block.",
      mined: (n: number) => `Your $5 has ${n} confirmation${s(n)}.`,
      final: "Your $5 is final. Nobody can take it back now.",
    },
    breakIt: "Break it for me",
    sound: { on: "Turn sound off", off: "Turn sound on" },
    other: "中文",
    why: "Why blocks come off",
    whyText: [
      "Now and then two people add a block at almost the same moment. For a while there are two versions of the chain. Then one gets longer, everyone switches to it, and the other is thrown away with everything in it. That's a reorg.",
      "Payments in the lost blocks go back to waiting, and usually end up in the winning branch a moment later. So nothing is stolen. But for a few seconds money that had arrived hasn't.",
    ],
    twoLedgers: "Why one ledger is wrong",
    twoLedgersText: [
      "The first ledger adds a payment when it sees one. It doesn't notice when the block disappears, and when the payment comes back it adds it again.",
      "The second keeps no running total. It remembers which block each payment is in, and adds up the blocks that are still there. When a block goes, its payments go with it, and the sum is right again. There is no undo step to forget.",
    ],
    more: ["I use the second kind in", "Session-key vault", ", a full payment system you can run on your own computer."],
    source: "How this page is made",
  },
  zh: {
    title: ["扯断", "区块链"],
    lead: "抓住一个区块往下拽。新的一扯就掉，越往深处越难扯。",
    waiting: "等待打包",
    confirmations: (n: number) => `${n} 个确认`,
    final: "已最终确认，扯不下来",
    ledgers: "这家店记了两本账",
    counting: "看到一笔就加一笔",
    summing: "把还在链上的区块加起来",
    wrongBy: (n: number) => `多了 $${n}`,
    right: "正确",
    noBreak: "扯断试试，看两本账怎么变。",
    broke: (n: number) => `你一次最多扯下了 ${n} 个区块。如果店家等满 ${n + 1} 个确认再发货，就不受影响。`,
    announce: (n: number) => `扯下了 ${n} 个区块，更长的分支正在接上来。`,
    send: "付 $5",
    yours: {
      waiting: "你的 $5 正在等待打包。",
      mined: (n: number) => `你的 $5 已有 ${n} 个确认。`,
      final: "你的 $5 已最终确认，谁也收不回去了。",
    },
    breakIt: "帮我扯断",
    sound: { on: "关闭声音", off: "打开声音" },
    other: "English",
    why: "区块为什么会掉",
    whyText: [
      "有时候两个人几乎同时加了一个区块，链就暂时有了两个版本。随后其中一条变得更长，大家都改用它，另一条连同里面的内容一起作废。这叫链重组。",
      "作废区块里的付款会回到等待队列，通常很快又被打包进胜出的那条链。所以没有人被偷钱，只是有几秒钟，已经到账的钱又不算到账了。",
    ],
    twoLedgers: "为什么有一本账是错的",
    twoLedgersText: [
      "第一本账看到付款就加上去。区块消失时它不知道，等付款重新出现，它又加了一遍。",
      "第二本账不存总数，只记住每笔付款在哪个区块里，需要时把还在的区块加起来。区块没了，里面的付款跟着没了，总数自然就对。没有“撤销”这一步，也就不会忘记撤销。",
    ],
    more: ["我在", "会话密钥金库", "里用的就是第二种，那是一套能在自己电脑上跑起来的完整支付系统。"],
    source: "这个页面是怎么做的",
  },
};
