export type MockMailKind = 'attachment' | 'body' | 'link';

export type MockMail = {
  id: string;
  labels: string[];
  kind: MockMailKind;
  subject: string;
  receivedOn: string;
  vendorName?: string;
  amountYen?: number;
  itemSummary?: string;
  registrationNumber?: string;
  bodyText?: string;
  attachmentId?: string;
  attachmentName?: string;
  requiresLogin?: boolean;
};

/** デモ用の模擬受信箱。実在のメールアドレスは置かない。 */
export const MOCK_MAILBOX: MockMail[] = [
  {
    id: 'msg-label-attach',
    labels: ['経理', '受信トレイ'],
    kind: 'attachment',
    subject: 'マウスの領収書',
    receivedOn: '2026-12-12',
    vendorName: 'デジタル商事',
    amountYen: 4400,
    itemSummary: 'ワイヤレスマウス',
    registrationNumber: 'T1234567890123',
    attachmentId: 'att-mouse-1',
    attachmentName: 'mouse-receipt.txt',
  },
  {
    id: 'msg-label-body',
    labels: ['経理'],
    kind: 'body',
    subject: '通信費の案内',
    receivedOn: '2026-12-08',
    vendorName: 'みなと通信',
    amountYen: 3300,
    itemSummary: '回線利用料',
    bodyText:
      'みなと通信\n2026年12月8日\n回線利用料\n合計 3,300円\n本文のみの電子取引です。',
  },
  {
    id: 'msg-label-link',
    labels: ['経理'],
    kind: 'link',
    subject: '請求書ダウンロードのご案内',
    receivedOn: '2026-12-18',
    vendorName: '青葉商事',
    amountYen: 110000,
    itemSummary: '請求書リンク',
    requiresLogin: true,
  },
  {
    id: 'msg-outside-label',
    labels: ['受信トレイ', '個人'],
    kind: 'attachment',
    subject: '私用の買い物',
    receivedOn: '2026-12-05',
    vendorName: '駅前マート',
    amountYen: 1280,
    itemSummary: '日用品',
    attachmentId: 'att-private-1',
    attachmentName: 'private-receipt.txt',
  },
];
