export type LookupResultStatus = 'registered' | 'not_found' | 'invalid' | 'unconfirmed';
export type DateRelation = 'on_or_after' | 'before' | 'unknown';

export type NtaLookupResult = {
  resultStatus: LookupResultStatus;
  publishedName: string | null;
  registeredOn: string | null;
  dateRelation: DateRelation;
  note: string;
};

const REG_PATTERN = /^T\d{13}$/;

const MOCK_REGISTRY: Record<
  string,
  { publishedName: string; registeredOn: string }
> = {
  T1234567890123: {
    publishedName: 'デジタル商事',
    registeredOn: '2023-10-01',
  },
  T0000000000001: {
    publishedName: '青葉商事',
    registeredOn: '2026-12-15',
  },
};

function dateRelation(transactionDate: string | null, registeredOn: string | null): DateRelation {
  if (!transactionDate || !registeredOn) return 'unknown';
  return transactionDate >= registeredOn ? 'on_or_after' : 'before';
}

/** 国税庁公表情報の模擬応答。控除可否は返さない。 */
export function lookupRegistrationMock(input: {
  registrationNumber: string;
  transactionDate: string | null;
  simulateFailure?: boolean;
}): NtaLookupResult {
  if (input.simulateFailure) {
    return {
      resultStatus: 'unconfirmed',
      publishedName: null,
      registeredOn: null,
      dateRelation: 'unknown',
      note: '通信に失敗したため未確認です。控除可否は判断していません。',
    };
  }

  const number = input.registrationNumber.trim().toUpperCase();
  if (!REG_PATTERN.test(number)) {
    return {
      resultStatus: 'invalid',
      publishedName: null,
      registeredOn: null,
      dateRelation: 'unknown',
      note: '登録番号の形式が違います。控除可否は判断していません。',
    };
  }

  const hit = MOCK_REGISTRY[number];
  if (!hit) {
    return {
      resultStatus: 'not_found',
      publishedName: null,
      registeredOn: null,
      dateRelation: 'unknown',
      note: '公表情報に該当がありません。控除可否は判断していません。',
    };
  }

  const relation = dateRelation(input.transactionDate, hit.registeredOn);
  const relationNote =
    relation === 'on_or_after'
      ? '取引日は登録日以降です。'
      : relation === 'before'
        ? '取引日は登録日より前です。'
        : '取引日との関係は未確定です。';

  return {
    resultStatus: 'registered',
    publishedName: hit.publishedName,
    registeredOn: hit.registeredOn,
    dateRelation: relation,
    note: `${relationNote} 照会結果は確認材料であり、控除可否はアプリが決めません。`,
  };
}
