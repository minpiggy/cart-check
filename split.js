'use strict';

/**
 * 가격 배열을 두 그룹으로 나눠 합계 차이를 최소화합니다.
 * @param {number[]} weights - 각 단위의 가격(정수)
 * @returns {{ inA: boolean[], exact: boolean }}
 *   inA[k] === true 이면 k번째 단위는 카트 A에 담김
 *   exact === true 이면 최적해(DP), false 이면 근사해(탐욕)
 */
function partitionItems(weights) {
  const n = weights.length;
  if (n === 0) return { inA: [], exact: true };

  // 1) 최대공약수로 나눠 계산량 감소 (예: 10원 단위 → 1/10)
  const gcd = (a, b) => { while (b) [a, b] = [b, a % b]; return a; };
  const g = weights.reduce((acc, w) => gcd(acc, w), 0) || 1;
  const w = weights.map(x => x / g);

  const total = w.reduce((a, b) => a + b, 0);
  const half = Math.floor(total / 2);

  // 2) 계산량이 너무 크면 탐욕 알고리즘으로 대체 (휴대폰에서 멈춤 방지)
  const MAX_OPS = 80_000_000;
  if (n * half > MAX_OPS) {
    return { inA: greedyPartition(weights), exact: false };
  }

  // 3) 부분합 DP
  // from[s] = 합계 s를 처음 만든 단위의 번호 (-1: 만들 수 없음)
  const from = new Int32Array(half + 1).fill(-1);
  from[0] = n; // 합계 0은 아무것도 안 담아도 가능 (표시용 값)

  for (let i = 0; i < n; i++) {
    const wi = w[i];
    if (wi === 0) continue;
    // 뒤에서부터 순회해야 같은 단위를 두 번 쓰지 않음
    for (let s = half; s >= wi; s--) {
      if (from[s] === -1 && from[s - wi] !== -1) from[s] = i;
    }
  }

  // 4) 절반 이하에서 가장 큰 합계 찾기
  let best = half;
  while (best > 0 && from[best] === -1) best--;

  // 5) 역추적으로 카트 A에 담을 단위 복원
  const inA = new Array(n).fill(false);
  let s = best;
  while (s > 0) {
    const i = from[s];
    inA[i] = true;
    s -= w[i];
  }
  return { inA, exact: true };
}

/** 근사 방식: 비싼 것부터 합계가 작은 카트에 담기 */
function greedyPartition(weights) {
  const order = weights.map((w, i) => i).sort((a, b) => weights[b] - weights[a]);
  const inA = new Array(weights.length).fill(false);
  let sumA = 0, sumB = 0;
  for (const i of order) {
    if (sumA <= sumB) { inA[i] = true; sumA += weights[i]; }
    else { sumB += weights[i]; }
  }
  return inA;
}