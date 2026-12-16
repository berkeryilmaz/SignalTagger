/**
 * Sinyal Filtreleme — Savitzky-Golay Filtresi
 * =============================================
 *
 * Teori: Savitzky-Golay Düzleştirme Filtresi
 * ─────────────────────────────────────────────
 * Veriye hareketli bir pencere içinde en küçük kareler yöntemiyle
 * polinom uydurur. Klasik hareketli ortalamadan farklı olarak,
 * sinyal tepe noktalarını ve şeklini daha iyi korur.
 *
 * Parametreler:
 *   w (pencere) = 2m+1 nokta (m: yarı-genişlik)
 *   p (derece)  = polinom derecesi (p < w olmalı)
 *
 * Filtrelenmiş değer, katsayılarla konvolüsyondur:
 *   ŷ(i) = Σ_{j=-m}^{m} c_j · y(i+j)
 *
 * Katsayılar math_utils.js'deki calcSGWeights() ile hesaplanır.
 *
 * Türev (d/dx):
 * Sonlu farklar yöntemiyle merkezi türev:
 *   y'(i) ≈ (y(i+1) - y(i-1)) / 2
 *
 * Referans:
 *   Savitzky, A.; Golay, M.J.E. (1964). Analytical Chemistry.
 *   36(8): 1627–1639. doi:10.1021/ac60214a047
 *
 *   Steinier, J.; Termonia, Y.; Deltour, J. (1972).
 *   Analytical Chemistry. 44(11): 1906–1909.
 *
 * R² (Belirleme Katsayısı):
 * ─────────────────────────
 * Filtrenin orijinal sinyali ne kadar iyi koruduğunu ölçer:
 *   R² = 1 - SS_res / SS_tot
 *   SS_res = Σ (yᵢ - ŷᵢ)²   (artık kareler toplamı)
 *   SS_tot = Σ (yᵢ - ȳ)²    (toplam kareler toplamı)
 *
 * R² → 1: mükemmel koruma, R² → 0: çok fazla düzleştirme
 */

let isCalculating = false;

function toggleSmooth() {
    updateState({ isSmoothEnabled: !state.isSmoothEnabled });
    if (state.isSmoothEnabled) {
        if (elements.sgToggleBtn) elements.sgToggleBtn.classList.add("active-green");
        if (elements.sgSettingsPanel) elements.sgSettingsPanel.classList.add("show");
        recalcFilters();
    } else {
        if (elements.sgToggleBtn) elements.sgToggleBtn.classList.remove("active-green");
        if (elements.sgSettingsPanel) elements.sgSettingsPanel.classList.remove("show");
        updateState({ smoothedSignal: null, smoothDerivativeSignal: null });
        draw(true);
    }
}

function recalcFilters() {
    if (!state.signal || state.signal.length === 0) {
        hideLoading();
        return;
    }
    if (isCalculating) return;
    isCalculating = true;

    showLoading("Calculating Filters...", "Initializing...");

    setTimeout(() => {
        let w = parseInt(elements.sgWindowInput.value) || 11;
        if (w % 2 === 0) w++;
        elements.sgWindowInput.value = w;
        let o = parseInt(elements.sgOrderInput.value) || 2;
        updateState({ sgWindow: w, sgOrder: o });

        let factor = Math.pow(10, state.dataPrecision);
        let totalLen = state.signal.length;

        const CHUNK_SIZE = 500000;

        // rawDerivativeSignal tahsisi
        let rawDeriv = state.rawDerivativeSignal;
        if (!rawDeriv || rawDeriv.length !== totalLen) {
            rawDeriv = new Float32Array(totalLen);
            updateState({ rawDerivativeSignal: rawDeriv });
        }

        let smoothed = null;
        let smoothDeriv = null;

        if (state.isSmoothEnabled) {
            if (!state.smoothedSignal || state.smoothedSignal.length !== totalLen) {
                smoothed = new Float32Array(totalLen);
                updateState({ smoothedSignal: smoothed });
            } else {
                smoothed = state.smoothedSignal;
            }

            if (!state.smoothDerivativeSignal || state.smoothDerivativeSignal.length !== totalLen) {
                smoothDeriv = new Float32Array(totalLen);
                updateState({ smoothDerivativeSignal: smoothDeriv });
            } else {
                smoothDeriv = state.smoothDerivativeSignal;
            }
        } else {
            updateState({ smoothedSignal: null, smoothDerivativeSignal: null });
        }

        // SG katsayıları (math_utils.js'den)
        let sgWeights = null;
        let sgM = 0;
        if (state.isSmoothEnabled) {
            if (o >= w) o = w - 1;
            sgM = Math.floor(w / 2);
            sgWeights = calcSGWeights(sgM, o);
        }

        let offset = 0;
        const signal = state.signal;

        function processChunk() {
            let end = Math.min(offset + CHUNK_SIZE, totalLen);

            // 1. Ham Türev: y'(i) ≈ (y(i+1) - y(i-1)) / 2
            for (let i = offset; i < end; i++) {
                if (i === 0 || i === totalLen - 1) {
                    rawDeriv[i] = 0;
                } else {
                    rawDeriv[i] = Math.round(((signal[i + 1] - signal[i - 1]) / 2) * factor) / factor;
                }
            }

            // 2. SG Düzleştirme & Düzleştirilmiş Türev
            if (state.isSmoothEnabled) {
                for (let i = offset; i < end; i++) {
                    if (i < sgM || i >= totalLen - sgM) {
                        smoothed[i] = signal[i];
                    } else {
                        let sum = 0;
                        for (let j = -sgM; j <= sgM; j++) {
                            sum += signal[i + j] * sgWeights[j + sgM];
                        }
                        smoothed[i] = sum;
                    }
                }

                for (let i = offset; i < end; i++) {
                    if (i === 0 || i === totalLen - 1) {
                        smoothDeriv[i] = 0;
                    } else {
                        smoothDeriv[i] = Math.round(((smoothed[i + 1] - smoothed[i - 1]) / 2) * factor) / factor;
                    }
                }
            }

            offset = end;
            let progress = Math.round((offset / totalLen) * 100);
            updateProgressBar(progress);
            if (elements.loadingText) elements.loadingText.textContent = `Calculating Filters... ${progress}%`;

            if (offset < totalLen) {
                setTimeout(processChunk, 0);
            } else {
                isCalculating = false;
                hideLoading();
                draw(true);
            }
        }

        processChunk();

    }, 50);
}

/**
 * SG filtresini tüm veriye uygular (bağımsız fonksiyon).
 * SG Wizard tarafından kullanılır.
 */
function applySavitzkyGolay(data, windowSize, order) {
    let m = Math.floor(windowSize / 2);
    let weights = calcSGWeights(m, order);
    let result = new Float32Array(data.length);

    for (let i = 0; i < data.length; i++) {
        if (i < m || i >= data.length - m) {
            result[i] = data[i];
        } else {
            let sum = 0;
            for (let j = -m; j <= m; j++) {
                sum += data[i + j] * weights[j + m];
            }
            result[i] = sum;
        }
    }
    return result;
}

/**
 * Kayan pencere (rolling window) istatistiği uygular.
 *
 * Desteklenen işlemler:
 *   - 'mean' (veya 'avg', 'average'): Kayan ortalama (O(N) prefix sum)
 *   - 'sum': Kayan toplam (O(N) prefix sum)
 *   - 'rms': Kayan karekök ortalama (O(N) prefix sum)
 *   - 'std': Kayan standart sapma (O(N) kaydırılmış prefix sum)
 *   - 'min' / 'max': Kayan minimum / maksimum (O(N) monotonic deque)
 *   - 'median': Kayan medyan (sıralı kayan pencere + binary search)
 *   - 'mode': Kayan mod (frekans haritası + kova sayacı; eşitlikte medyan)
 *
 * @param {Float32Array|Int8Array|Uint8Array|number[]} data - Giriş sinyali
 * @param {object} [options]
 * @param {string} [options.operation='mean'] - İşlem türü
 * @param {number} [options.window=5] - Pencere genişliği (>= 1)
 * @param {string} [options.align='center'] - 'center' | 'trailing' | 'leading'
 * @param {string} [options.edgeMode='shrink'] - 'shrink' | 'edge' | 'nan'
 * @param {number} [options.precision=-1] - Mode için ondalık hassasiyet (-1: otomatik)
 * @returns {Float32Array}
 */
function applyRollingStat(data, options = {}) {
    const n = data ? data.length : 0;
    const out = new Float32Array(n);
    if (n === 0) return out;

    let op = (options.operation || 'mean').toLowerCase();
    if (op === 'avg' || op === 'average') op = 'mean';

    let w = Math.floor(Number(options.window));
    if (isNaN(w) || w < 1) w = 5;

    const align = options.align || 'center';
    const edgeMode = options.edgeMode || 'shrink';

    let startOffset, endOffset;
    if (align === 'trailing') {
        startOffset = -(w - 1);
        endOffset = 0;
    } else if (align === 'leading') {
        startOffset = 0;
        endOffset = w - 1;
    } else {
        // 'center' (exact length w for both odd and even w)
        startOffset = -Math.floor((w - 1) / 2);
        endOffset = startOffset + w - 1;
    }

    // --- 1. MEAN / SUM / RMS / STD (O(N) via Float64 prefix sums) ---
    if (op === 'mean' || op === 'sum' || op === 'rms' || op === 'std') {
        let hasNonFinite = false;
        let finiteSum = 0;
        let finiteCount = 0;
        for (let i = 0; i < n; i++) {
            const v = data[i];
            if (Number.isFinite(v)) {
                finiteSum += v;
                finiteCount++;
            } else {
                hasNonFinite = true;
            }
        }

        const prefixValid = hasNonFinite ? new Int32Array(n + 1) : null;
        const mu0 = (op === 'std' && finiteCount > 0) ? (finiteSum / finiteCount) : 0;

        const prefix1 = (op === 'mean' || op === 'sum' || op === 'std') ? new Float64Array(n + 1) : null;
        const prefix2 = (op === 'rms' || op === 'std') ? new Float64Array(n + 1) : null;

        for (let i = 0; i < n; i++) {
            const v = data[i];
            const ok = !hasNonFinite || Number.isFinite(v);
            if (prefixValid) prefixValid[i + 1] = prefixValid[i] + (ok ? 1 : 0);
            if (ok) {
                if (op === 'std') {
                    const d = v - mu0;
                    prefix1[i + 1] = prefix1[i] + d;
                    prefix2[i + 1] = prefix2[i] + d * d;
                } else {
                    if (prefix1) prefix1[i + 1] = prefix1[i] + v;
                    if (prefix2) prefix2[i + 1] = prefix2[i] + v * v;
                }
            } else {
                if (prefix1) prefix1[i + 1] = prefix1[i];
                if (prefix2) prefix2[i + 1] = prefix2[i];
            }
        }

        const edgeL = data[0];
        const edgeR = data[n - 1];
        const edgeLOk = Number.isFinite(edgeL);
        const edgeROk = Number.isFinite(edgeR);
        const edgeLD = edgeLOk ? (edgeL - mu0) : 0;
        const edgeRD = edgeROk ? (edgeR - mu0) : 0;

        for (let i = 0; i < n; i++) {
            const rawLo = i + startOffset;
            const rawHi = i + endOffset;

            if (edgeMode === 'nan' && (rawLo < 0 || rawHi >= n)) {
                out[i] = NaN;
                continue;
            }

            const lo = rawLo < 0 ? 0 : rawLo;
            const hi = rawHi >= n ? n - 1 : rawHi;

            let cnt = prefixValid ? (prefixValid[hi + 1] - prefixValid[lo]) : (hi - lo + 1);
            let s1 = prefix1 ? (prefix1[hi + 1] - prefix1[lo]) : 0;
            let s2 = prefix2 ? (prefix2[hi + 1] - prefix2[lo]) : 0;

            if (edgeMode === 'edge') {
                const leftPad = rawLo < 0 ? -rawLo : 0;
                const rightPad = rawHi >= n ? (rawHi - (n - 1)) : 0;
                if (leftPad > 0 && edgeLOk) {
                    cnt += leftPad;
                    if (op === 'std') {
                        s1 += leftPad * edgeLD;
                        s2 += leftPad * edgeLD * edgeLD;
                    } else {
                        if (prefix1) s1 += leftPad * edgeL;
                        if (prefix2) s2 += leftPad * edgeL * edgeL;
                    }
                }
                if (rightPad > 0 && edgeROk) {
                    cnt += rightPad;
                    if (op === 'std') {
                        s1 += rightPad * edgeRD;
                        s2 += rightPad * edgeRD * edgeRD;
                    } else {
                        if (prefix1) s1 += rightPad * edgeR;
                        if (prefix2) s2 += rightPad * edgeR * edgeR;
                    }
                }
            }

            if (cnt === 0) {
                out[i] = NaN;
            } else if (op === 'sum') {
                out[i] = s1;
            } else if (op === 'mean') {
                out[i] = s1 / cnt;
            } else if (op === 'rms') {
                out[i] = Math.sqrt(Math.max(0, s2 / cnt));
            } else {
                // 'std' (population standard deviation)
                const meanD = s1 / cnt;
                const variance = Math.max(0, (s2 / cnt) - meanD * meanD);
                out[i] = Math.sqrt(variance);
            }
        }
        return out;
    }

    // --- 2. MIN / MAX (O(N) via monotonic deque) ---
    if (op === 'min' || op === 'max') {
        const isMin = (op === 'min');
        const deque = new Int32Array(n);
        let head = 0;
        let tail = 0;
        let nextPush = 0;

        for (let i = 0; i < n; i++) {
            const rawLo = i + startOffset;
            const rawHi = i + endOffset;
            const lo = rawLo < 0 ? 0 : rawLo;
            const hi = rawHi >= n ? n - 1 : rawHi;

            while (nextPush <= hi) {
                const v = data[nextPush];
                if (Number.isFinite(v)) {
                    if (isMin) {
                        while (tail > head && data[deque[tail - 1]] >= v) tail--;
                    } else {
                        while (tail > head && data[deque[tail - 1]] <= v) tail--;
                    }
                    deque[tail++] = nextPush;
                }
                nextPush++;
            }

            while (head < tail && deque[head] < lo) head++;

            if (edgeMode === 'nan' && (rawLo < 0 || rawHi >= n)) {
                out[i] = NaN;
            } else {
                out[i] = (head < tail) ? data[deque[head]] : NaN;
            }
        }
        return out;
    }

    // --- 3. MEDIAN (sliding sorted Float64Array + binary search + copyWithin) ---
    if (op === 'median') {
        const buf = new Float64Array(w);
        let size = 0;

        const insertVal = (val) => {
            if (!Number.isFinite(val)) return;
            let lo = 0, hi = size;
            while (lo < hi) {
                const mid = (lo + hi) >>> 1;
                if (buf[mid] < val) lo = mid + 1;
                else hi = mid;
            }
            if (lo < size) buf.copyWithin(lo + 1, lo, size);
            buf[lo] = val;
            size++;
        };

        const removeVal = (val) => {
            if (!Number.isFinite(val) || size === 0) return;
            let lo = 0, hi = size;
            while (lo < hi) {
                const mid = (lo + hi) >>> 1;
                if (buf[mid] < val) lo = mid + 1;
                else hi = mid;
            }
            if (lo < size && buf[lo] === val) {
                if (lo < size - 1) buf.copyWithin(lo, lo + 1, size);
                size--;
            }
        };

        const isEdge = (edgeMode === 'edge');
        const getSample = (k) => {
            if (isEdge) {
                if (k < 0) return data[0];
                if (k >= n) return data[n - 1];
            }
            return data[k];
        };

        let curLo = 0;
        let curHi = -1;

        for (let i = 0; i < n; i++) {
            const rawLo = i + startOffset;
            const rawHi = i + endOffset;
            const targetLo = isEdge ? rawLo : (rawLo < 0 ? 0 : rawLo);
            const targetHi = isEdge ? rawHi : (rawHi >= n ? n - 1 : rawHi);

            if (i === 0) {
                for (let k = targetLo; k <= targetHi; k++) insertVal(getSample(k));
            } else {
                for (let k = curLo; k < targetLo; k++) removeVal(getSample(k));
                for (let k = curHi + 1; k <= targetHi; k++) insertVal(getSample(k));
            }
            curLo = targetLo;
            curHi = targetHi;

            if (edgeMode === 'nan' && (rawLo < 0 || rawHi >= n)) {
                out[i] = NaN;
            } else if (size === 0) {
                out[i] = NaN;
            } else if ((size & 1) === 1) {
                out[i] = buf[size >> 1];
            } else {
                out[i] = 0.5 * (buf[(size >> 1) - 1] + buf[size >> 1]);
            }
        }
        return out;
    }

    // --- 4. MODE (sliding frequency map + count buckets; median on ties) ---
    if (op === 'mode') {
        let p = (options.precision !== undefined && options.precision !== null) ? parseInt(options.precision) : -1;
        if (isNaN(p) || p < 0) {
            p = (typeof window !== 'undefined' && window.state && window.state.dataPrecision !== undefined)
                ? window.state.dataPrecision : 3;
        }
        p = Math.max(0, Math.min(9, p));
        const factor = Math.pow(10, p);

        const freq = new Map();
        const buckets = [];
        let maxCount = 0;
        const tieBuf = new Float64Array(w);

        const addKey = (val) => {
            if (!Number.isFinite(val)) return;
            const k = Math.round(val * factor) || 0;
            const oldC = freq.get(k) || 0;
            const newC = oldC + 1;
            freq.set(k, newC);
            if (oldC > 0) buckets[oldC].delete(k);
            if (!buckets[newC]) buckets[newC] = new Set();
            buckets[newC].add(k);
            if (newC > maxCount) maxCount = newC;
        };

        const removeKey = (val) => {
            if (!Number.isFinite(val)) return;
            const k = Math.round(val * factor) || 0;
            const oldC = freq.get(k);
            if (!oldC) return;
            const newC = oldC - 1;
            buckets[oldC].delete(k);
            if (newC === 0) {
                freq.delete(k);
            } else {
                freq.set(k, newC);
                buckets[newC].add(k);
            }
            while (maxCount > 0 && (!buckets[maxCount] || buckets[maxCount].size === 0)) {
                maxCount--;
            }
        };

        const isEdge = (edgeMode === 'edge');
        const getSample = (k) => {
            if (isEdge) {
                if (k < 0) return data[0];
                if (k >= n) return data[n - 1];
            }
            return data[k];
        };

        let curLo = 0;
        let curHi = -1;

        for (let i = 0; i < n; i++) {
            const rawLo = i + startOffset;
            const rawHi = i + endOffset;
            const targetLo = isEdge ? rawLo : (rawLo < 0 ? 0 : rawLo);
            const targetHi = isEdge ? rawHi : (rawHi >= n ? n - 1 : rawHi);

            if (i === 0) {
                for (let k = targetLo; k <= targetHi; k++) addKey(getSample(k));
            } else {
                for (let k = curLo; k < targetLo; k++) removeKey(getSample(k));
                for (let k = curHi + 1; k <= targetHi; k++) addKey(getSample(k));
            }
            curLo = targetLo;
            curHi = targetHi;

            if (edgeMode === 'nan' && (rawLo < 0 || rawHi >= n)) {
                out[i] = NaN;
            } else if (maxCount === 0) {
                out[i] = NaN;
            } else {
                const topSet = buckets[maxCount];
                const m = topSet.size;
                if (m === 1) {
                    out[i] = topSet.values().next().value / factor;
                } else if (m === 2) {
                    const it = topSet.values();
                    out[i] = (it.next().value + it.next().value) / (2 * factor);
                } else {
                    let idx = 0;
                    for (const k of topSet) tieBuf[idx++] = k;
                    const slice = tieBuf.subarray(0, m);
                    slice.sort();
                    if ((m & 1) === 1) {
                        out[i] = slice[m >> 1] / factor;
                    } else {
                        out[i] = 0.5 * (slice[(m >> 1) - 1] + slice[m >> 1]) / factor;
                    }
                }
            }
        }
        return out;
    }

    throw new Error(`Unsupported rolling operation: ${options.operation}`);
}

/**
 * R² belirleme katsayısını hesaplar.
 */
function calculateR2(original, smoothed) {
    let ssRes = 0;
    let ssTot = 0;
    let mean = 0;
    for (let v of original) mean += v;
    mean /= original.length;

    for (let i = 0; i < original.length; i++) {
        ssRes += Math.pow(original[i] - smoothed[i], 2);
        ssTot += Math.pow(original[i] - mean, 2);
    }
    return 1 - (ssRes / ssTot);
}

function applySmoothingToRaw() {
    if (!state.isSmoothEnabled || !state.smoothedSignal) return alert("Please enable smoothing first.");
    if (!confirm("Overwrite raw signal with smoothed version? This cannot be undone.")) return;

    state.signal.set(state.smoothedSignal);
    updateState({
        isSmoothEnabled: false,
        smoothedSignal: null,
        smoothDerivativeSignal: null
    });

    if (elements.sgToggleBtn) elements.sgToggleBtn.classList.remove("active-green");
    if (elements.sgSettingsPanel) elements.sgSettingsPanel.classList.remove("show");

    recalcFilters();
}

window.toggleSmooth = toggleSmooth;
window.recalcFilters = recalcFilters;
window.applySmoothingToRaw = applySmoothingToRaw;
window.applySavitzkyGolay = applySavitzkyGolay;
window.applyRollingStat = applyRollingStat;
window.calculateR2 = calculateR2;
