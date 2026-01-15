/**
 * Модуль расчёта теплопотерь и подбора мощности приборов отопления
 * Стадия «П» — расчёт на основе физических параметров ограждающих конструкций
 *
 * Формула: Q = (S × U × ΔT) × k_запас
 *
 * ВАЖНО: Расчётная мощность приведена к температурному напору системы.
 * Выбор габаритов приборов (300/500 мм) осуществляется поставщиком
 * при сохранении расчётной мощности.
 */

// ========== КЛИМАТИЧЕСКИЕ ПАРАМЕТРЫ ==========
const climateParams = {
    t_outside: -26,      // Расчётная наружная температура, °C
    t_inside: 20,        // Расчётная внутренняя температура, °C
    get deltaT() {       // Расчётный температурный перепад
        return this.t_inside - this.t_outside;
    }
};

// ========== КОЭФФИЦИЕНТЫ ТЕПЛОПЕРЕДАЧИ U (Вт/м²·К) ==========
const heatTransferCoeffs = {
    window_pvc: 1.3,     // ПВХ-окна (двухкамерный стеклопакет)
    window_vitrage: 1.4, // Витражное остекление (1-й этаж)
    facade: 0.25,        // Фасадные стены
    roof: 0.20           // Кровля (для верхнего этажа)
};

// ========== КОЭФФИЦИЕНТ ЗАПАСА ==========
const K_RESERVE = 1.2;   // Включает инфильтрацию и неучтённые потери

// ========== ТЕМПЕРАТУРНЫЙ РЕЖИМ СИСТЕМЫ ОТОПЛЕНИЯ ==========
let heatingSystemParams = {
    t_supply: 85,        // Температура подачи, °C
    t_return: 60,        // Температура обратки, °C
    t_room: 20,          // Температура в помещении, °C

    // Расчётный температурный напор (для паспортных данных приборов)
    get deltaT_nominal() {
        return ((this.t_supply + this.t_return) / 2) - this.t_room;
    }
};

// Номинальные условия для паспортной мощности радиаторов (EN 442)
const NOMINAL_CONDITIONS = {
    t_supply: 75,
    t_return: 65,
    t_room: 20,
    get deltaT() {
        return ((this.t_supply + this.t_return) / 2) - this.t_room;
    }
};

// ========== ШАГ ОКРУГЛЕНИЯ МОЩНОСТИ ==========
const POWER_STEP = 100; // Вт — шаг округления для спецификации

// ========== УДЕЛЬНАЯ ТЕПЛООТДАЧА РАДИАТОРОВ (Вт/м при ΔT=50K, EN 442: 75/65/20) ==========
/**
 * Таблица удельной теплоотдачи стальных панельных радиаторов
 * Значения в Вт на погонный метр длины при номинальных условиях (75/65/20)
 *
 * Типы:
 *   10 — однорядный без конвектора
 *   11 — однорядный с одним конвектором
 *   21 — двухрядный с одним конвектором
 *   22 — двухрядный с двумя конвекторами
 *   33 — трёхрядный с тремя конвекторами
 */
const RADIATOR_SPECIFIC_POWER = {
    // Тип 10 (однорядный без конвектора)
    10: {
        300: 320,   // Вт/м
        500: 510,   // Вт/м
        600: 590,   // Вт/м
        900: 840    // Вт/м
    },
    // Тип 11 (однорядный с конвектором)
    11: {
        300: 460,   // Вт/м
        500: 820,   // Вт/м — базовое значение
        600: 950,   // Вт/м
        900: 1350   // Вт/м
    },
    // Тип 21 (двухрядный с одним конвектором)
    21: {
        300: 590,   // Вт/м
        500: 1050,  // Вт/м — указано в ТЗ
        600: 1220,  // Вт/м
        900: 1730   // Вт/м
    },
    // Тип 22 (двухрядный с двумя конвекторами)
    22: {
        300: 750,   // Вт/м
        500: 1350,  // Вт/м — указано в ТЗ
        600: 1570,  // Вт/м
        900: 2230   // Вт/м
    },
    // Тип 33 (трёхрядный с тремя конвекторами)
    33: {
        300: 1020,  // Вт/м
        500: 1850,  // Вт/м
        600: 2150,  // Вт/м
        900: 3050   // Вт/м
    }
};

// Доступные типы и высоты радиаторов
const RADIATOR_TYPES = [10, 11, 21, 22, 33];
const RADIATOR_HEIGHTS = [300, 500, 600, 900];

// Ограничения по длине радиатора
const RADIATOR_LENGTH_CONSTRAINTS = {
    min: 0.4,       // Минимальная длина, м
    max: 3.0,       // Максимальная длина, м
    step: 0.1,      // Шаг округления, м (100 мм)
    warnAbove: 2.5  // Предупреждение о разделении при длине больше, м
};

// Показатель степени для пересчёта мощности по температурному напору
const RADIATOR_EXPONENT_N = 1.3;

/**
 * Округление мощности ВВЕРХ до ближайшего шага (по умолчанию 100 Вт)
 * @param {number} powerW - Мощность в Вт
 * @param {number} step - Шаг округления (по умолчанию 100)
 * @returns {number} - Округлённая мощность
 */
function roundPowerUp(powerW, step = POWER_STEP) {
    return Math.ceil(powerW / step) * step;
}

/**
 * Округление длины радиатора ВВЕРХ с шагом 100 мм
 * @param {number} lengthM - Длина в метрах
 * @param {number} step - Шаг округления в метрах (по умолчанию 0.1)
 * @returns {number} - Округлённая длина в метрах
 */
function roundLengthUp(lengthM, step = RADIATOR_LENGTH_CONSTRAINTS.step) {
    return Math.ceil(lengthM / step) * step;
}

/**
 * Получение удельной теплоотдачи радиатора (Вт/м)
 * @param {number} type - Тип радиатора (10, 11, 21, 22, 33)
 * @param {number} height - Высота в мм (300, 500, 600, 900)
 * @returns {number|null} - Удельная теплоотдача в Вт/м или null если не найдено
 */
function getSpecificPower(type, height) {
    if (!RADIATOR_SPECIFIC_POWER[type]) {
        console.warn(`Тип радиатора ${type} не найден в таблице`);
        return null;
    }
    if (!RADIATOR_SPECIFIC_POWER[type][height]) {
        console.warn(`Высота ${height}мм не найдена для типа ${type}`);
        return null;
    }
    return RADIATOR_SPECIFIC_POWER[type][height];
}

/**
 * Корректировка мощности по температурному напору ΔT
 * Формула: Q = Q_nom × (ΔT / 70)^n, где n = 1.3
 *
 * @param {number} nominalPowerW - Номинальная мощность при ΔT=50K (EN 442), Вт
 * @param {number} actualDeltaT - Фактический температурный напор, K
 * @param {number} nominalDeltaT - Номинальный температурный напор (по умолчанию 50K для EN 442)
 * @returns {number} - Скорректированная мощность, Вт
 */
function adjustPowerByDeltaT(nominalPowerW, actualDeltaT, nominalDeltaT = 50) {
    if (actualDeltaT <= 0 || nominalDeltaT <= 0) {
        return 0;
    }
    // Q = Q_nom × (ΔT_факт / ΔT_ном)^n
    const factor = Math.pow(actualDeltaT / nominalDeltaT, RADIATOR_EXPONENT_N);
    return nominalPowerW * factor;
}

/**
 * Расчёт фактического температурного напора системы отопления
 * ΔT = (t_подачи + t_обратки) / 2 - t_помещения
 *
 * @param {number} t_supply - Температура подачи, °C (по умолчанию 85)
 * @param {number} t_return - Температура обратки, °C (по умолчанию 60)
 * @param {number} t_room - Температура в помещении, °C (по умолчанию 20)
 * @returns {number} - Температурный напор, K
 */
function calculateDeltaT(t_supply = 85, t_return = 60, t_room = 20) {
    return ((t_supply + t_return) / 2) - t_room;
}

/**
 * Подбор размера радиатора по требуемой мощности
 *
 * Алгоритм:
 * 1. Получить удельную теплоотдачу для типа и высоты
 * 2. Скорректировать по фактическому ΔT (если отличается от номинального)
 * 3. Рассчитать длину: L = Q_требуемая / q_удельная
 * 4. Округлить длину вверх с шагом 100 мм
 * 5. Ограничить длину диапазоном [0.4м, 3.0м]
 * 6. Добавить предупреждение при длине > 2.5м
 *
 * @param {number} requiredPowerKW - Требуемая мощность, кВт
 * @param {number} targetType - Тип радиатора (10, 11, 21, 22, 33)
 * @param {number} targetHeight - Высота радиатора, мм (300, 500, 600, 900)
 * @param {object} [options] - Дополнительные параметры
 * @param {number} [options.t_supply=85] - Температура подачи, °C
 * @param {number} [options.t_return=60] - Температура обратки, °C
 * @param {number} [options.t_room=20] - Температура в помещении, °C
 * @returns {object} - Результат подбора
 */
function calculateRadiatorSize(requiredPowerKW, targetType, targetHeight, options = {}) {
    const {
        t_supply = heatingSystemParams.t_supply,
        t_return = heatingSystemParams.t_return,
        t_room = heatingSystemParams.t_room
    } = options;

    const requiredPowerW = requiredPowerKW * 1000;

    // Получаем номинальную удельную теплоотдачу (при ΔT=50K)
    const nominalSpecificPower = getSpecificPower(targetType, targetHeight);
    if (!nominalSpecificPower) {
        return {
            success: false,
            error: `Комбинация тип ${targetType} / высота ${targetHeight}мм не поддерживается`,
            type: targetType,
            height: targetHeight
        };
    }

    // Расчёт фактического температурного напора
    const nominalDeltaT = NOMINAL_CONDITIONS.deltaT; // 50K (EN 442: 75/65/20)
    const actualDeltaT = calculateDeltaT(t_supply, t_return, t_room);

    // Корректируем удельную теплоотдачу по фактическому ΔT
    const correctedSpecificPower = adjustPowerByDeltaT(nominalSpecificPower, actualDeltaT, nominalDeltaT);

    if (correctedSpecificPower <= 0) {
        return {
            success: false,
            error: 'Некорректный температурный режим системы',
            type: targetType,
            height: targetHeight
        };
    }

    // Расчёт длины: L = Q / q
    const rawLengthM = requiredPowerW / correctedSpecificPower;

    // Округление вверх с шагом 100 мм
    let roundedLengthM = roundLengthUp(rawLengthM);

    // Применяем ограничения
    const { min, max, warnAbove } = RADIATOR_LENGTH_CONSTRAINTS;
    let warning = null;
    let needsSplit = false;

    if (roundedLengthM < min) {
        roundedLengthM = min;
    }

    if (roundedLengthM > max) {
        roundedLengthM = max;
        needsSplit = true;
        warning = `Требуется разделение на ${Math.ceil(rawLengthM / max)} прибора`;
    } else if (roundedLengthM > warnAbove) {
        warning = 'Требуется разделение на 2 прибора';
        needsSplit = true;
    }

    // Расчёт фактической мощности подобранного радиатора
    const actualPowerW = Math.round(roundedLengthM * correctedSpecificPower);
    const actualPowerKW = actualPowerW / 1000;

    // Форматирование наименования
    const lengthMM = Math.round(roundedLengthM * 1000);
    const label = `Радиатор стальной тип ${targetType} ${targetHeight}x${lengthMM}`;

    return {
        success: true,
        // Входные параметры
        requiredPowerKW,
        requiredPowerW,
        type: targetType,
        height: targetHeight,
        // Расчётные параметры
        nominalSpecificPower,          // Вт/м при ΔT=50K
        correctedSpecificPower: Math.round(correctedSpecificPower), // Вт/м при фактическом ΔT
        actualDeltaT: Math.round(actualDeltaT * 10) / 10,
        nominalDeltaT,
        deltaT_correction: Math.round((actualDeltaT / nominalDeltaT) * 100) / 100,
        // Результат
        rawLengthM: Math.round(rawLengthM * 1000) / 1000,
        lengthM: roundedLengthM,
        lengthMM,
        actualPowerW,
        actualPowerKW,
        powerReserve: Math.round((actualPowerW / requiredPowerW - 1) * 100), // % запаса
        // Форматированный вывод
        label,
        // Предупреждения
        warning,
        needsSplit,
        // Температурный режим
        tempRegime: { t_supply, t_return, t_room }
    };
}

/**
 * Автоподбор оптимального радиатора для требуемой мощности
 * Перебирает типы и высоты, выбирая наиболее компактный вариант
 *
 * @param {number} requiredPowerKW - Требуемая мощность, кВт
 * @param {object} [preferences] - Предпочтения
 * @param {number[]} [preferences.preferredTypes] - Предпочтительные типы (по умолчанию [22, 21, 11])
 * @param {number[]} [preferences.preferredHeights] - Предпочтительные высоты (по умолчанию [500, 300])
 * @param {number} [preferences.maxLength] - Макс. допустимая длина, м (по умолчанию 2.5)
 * @param {object} [options] - Параметры температурного режима
 * @returns {object} - Оптимальный вариант или список альтернатив
 */
function selectOptimalRadiator(requiredPowerKW, preferences = {}, options = {}) {
    const {
        preferredTypes = [22, 21, 11],
        preferredHeights = [500, 300],
        maxLength = 2.5
    } = preferences;

    const candidates = [];

    // Перебираем предпочтительные комбинации
    for (const type of preferredTypes) {
        for (const height of preferredHeights) {
            const result = calculateRadiatorSize(requiredPowerKW, type, height, options);

            if (result.success && result.lengthM <= maxLength) {
                candidates.push({
                    ...result,
                    score: calculateRadiatorScore(result, preferences)
                });
            }
        }
    }

    // Сортируем по оценке (меньше — лучше)
    candidates.sort((a, b) => a.score - b.score);

    if (candidates.length === 0) {
        // Если не нашли подходящий, пробуем с разделением
        const fallback = calculateRadiatorSize(requiredPowerKW, 22, 500, options);
        return {
            success: false,
            message: 'Не найден радиатор в заданных ограничениях',
            fallback,
            suggestion: fallback.needsSplit
                ? `Рекомендуется установка ${Math.ceil(fallback.rawLengthM / maxLength)} приборов`
                : null
        };
    }

    return {
        success: true,
        optimal: candidates[0],
        alternatives: candidates.slice(1, 3)
    };
}

/**
 * Оценка радиатора для сортировки (меньше — лучше)
 */
function calculateRadiatorScore(radiator, preferences = {}) {
    let score = 0;

    // Штраф за длину (предпочитаем короче)
    score += radiator.lengthM * 10;

    // Штраф за избыточный запас мощности
    score += Math.abs(radiator.powerReserve) * 0.1;

    // Бонус за предпочтительный тип
    const typeIndex = (preferences.preferredTypes || []).indexOf(radiator.type);
    if (typeIndex >= 0) {
        score -= (3 - typeIndex) * 2;
    }

    // Бонус за предпочтительную высоту
    const heightIndex = (preferences.preferredHeights || []).indexOf(radiator.height);
    if (heightIndex >= 0) {
        score -= (2 - heightIndex) * 1.5;
    }

    return score;
}

/**
 * Групировка радиаторов по типоразмеру для спецификации
 * Формат: "Радиатор стальной тип [X] [Высота]x[Длина]"
 *
 * @param {object[]} radiators - Массив результатов calculateRadiatorSize
 * @returns {object[]} - Сгруппированные радиаторы с количеством
 */
function groupRadiatorsBySize(radiators) {
    if (!radiators || radiators.length === 0) return [];

    const groups = {};

    for (const rad of radiators) {
        if (!rad.success) continue;

        const key = `${rad.type}_${rad.height}_${rad.lengthMM}`;
        if (!groups[key]) {
            groups[key] = {
                type: rad.type,
                height: rad.height,
                lengthMM: rad.lengthMM,
                lengthM: rad.lengthM,
                label: rad.label,
                actualPowerW: rad.actualPowerW,
                count: 0,
                warnings: []
            };
        }
        groups[key].count++;
        if (rad.warning && !groups[key].warnings.includes(rad.warning)) {
            groups[key].warnings.push(rad.warning);
        }
    }

    return Object.values(groups).sort((a, b) => {
        // Сортировка: тип → высота → длина
        if (a.type !== b.type) return a.type - b.type;
        if (a.height !== b.height) return a.height - b.height;
        return a.lengthMM - b.lengthMM;
    });
}

/**
 * Расчёт логарифмического температурного напора (LMTD)
 * @param {number} t_supply - Температура подачи, °C
 * @param {number} t_return - Температура обратки, °C
 * @param {number} t_room - Температура в помещении, °C
 * @returns {number} - LMTD в °C
 */
function calculateLMTD(t_supply, t_return, t_room) {
    const dt1 = t_supply - t_room;
    const dt2 = t_return - t_room;

    // Защита от деления на ноль и некорректных значений
    if (dt1 <= 0 || dt2 <= 0 || dt1 === dt2) {
        return 0;
    }

    return (dt1 - dt2) / Math.log(dt1 / dt2);
}

/**
 * Получение коэффициента пересчёта мощности по LMTD
 * Пересчитывает требуемую мощность с учётом фактического температурного режима
 * @param {number} t_supply - Фактическая температура подачи, °C (из UI или 85)
 * @param {number} t_return - Фактическая температура обратки, °C (из UI или 60)
 * @param {number} t_room - Температура в помещении, °C (обычно 20)
 * @returns {number} - Коэффициент пересчёта
 */
function getLMTDCorrectionFactor(t_supply = 85, t_return = 60, t_room = 20) {
    // Номинальный LMTD (EN 442: 75/65/20)
    const LMTD_nom = calculateLMTD(
        NOMINAL_CONDITIONS.t_supply,
        NOMINAL_CONDITIONS.t_return,
        NOMINAL_CONDITIONS.t_room
    );

    // Фактический LMTD
    const LMTD_fact = calculateLMTD(t_supply, t_return, t_room);

    if (LMTD_nom === 0 || LMTD_fact === 0) {
        return 1.0;
    }

    // Показатель степени n ≈ 1.3 для панельных радиаторов
    const n = 1.3;

    return Math.pow(LMTD_fact / LMTD_nom, n);
}

/**
 * Расчёт теплопотерь через ограждающую конструкцию
 * Q = S × U × ΔT × k_запас
 *
 * @param {number} area - Площадь конструкции, м²
 * @param {number} U - Коэффициент теплопередачи, Вт/(м²·К)
 * @param {number} deltaT - Температурный перепад, °C (по умолчанию из climateParams)
 * @param {number} kReserve - Коэффициент запаса (по умолчанию 1.2)
 * @returns {number} - Теплопотери в Вт
 */
function calcHeatLoss(area, U, deltaT = climateParams.deltaT, kReserve = K_RESERVE) {
    return area * U * deltaT * kReserve;
}

/**
 * Расчёт теплопотерь через окно
 * @param {number} width - Ширина окна, м
 * @param {number} height - Высота окна, м
 * @param {string} windowType - Тип окна: 'pvc' или 'vitrage'
 * @returns {object} - { area, U, heatLoss }
 */
function calcWindowHeatLoss(width, height, windowType = 'pvc') {
    const area = width * height;
    const U = windowType === 'vitrage' ? heatTransferCoeffs.window_vitrage : heatTransferCoeffs.window_pvc;
    const heatLoss = calcHeatLoss(area, U);

    return {
        area: area,
        U: U,
        heatLossW: heatLoss,
        heatLossKw: heatLoss / 1000
    };
}

/**
 * Расчёт теплопотерь через фасад (стены)
 * @param {number} wallArea - Площадь стены (без окон), м²
 * @returns {object} - { area, U, heatLoss }
 */
function calcFacadeHeatLoss(wallArea) {
    const U = heatTransferCoeffs.facade;
    const heatLoss = calcHeatLoss(wallArea, U);

    return {
        area: wallArea,
        U: U,
        heatLossW: heatLoss,
        heatLossKw: heatLoss / 1000
    };
}

/**
 * Расчёт теплопотерь через кровлю (только для верхнего этажа)
 * @param {number} roofArea - Площадь кровли над помещением, м²
 * @returns {object} - { area, U, heatLoss }
 */
function calcRoofHeatLoss(roofArea) {
    const U = heatTransferCoeffs.roof;
    const heatLoss = calcHeatLoss(roofArea, U);

    return {
        area: roofArea,
        U: U,
        heatLossW: heatLoss,
        heatLossKw: heatLoss / 1000
    };
}

/**
 * Расчёт требуемой мощности прибора для помещения
 * Учитывает: стены + окна + кровля (если верхний этаж)
 *
 * @param {object} params - Параметры помещения
 * @param {number} params.floorArea - Площадь пола помещения, м²
 * @param {number} params.floorHeight - Высота этажа, м
 * @param {number} params.facadeLength - Длина наружной стены, м
 * @param {number} params.windowWidth - Ширина окна, м
 * @param {number} params.windowHeight - Высота окна, м
 * @param {number} params.windowCount - Количество окон
 * @param {string} params.windowType - Тип окна: 'pvc' или 'vitrage'
 * @param {boolean} params.isTopFloor - Верхний этаж (учёт кровли)
 * @param {number} params.roofArea - Площадь кровли (если верхний этаж)
 * @returns {object} - Детализация теплопотерь и требуемая мощность
 */
function getRequiredPower(params) {
    const {
        floorArea = 0,
        floorHeight = 2.8,
        facadeLength = 0,
        windowWidth = 1.5,
        windowHeight = 1.5,
        windowCount = 1,
        windowType = 'pvc',
        isTopFloor = false,
        roofArea = 0
    } = params;

    // 1. Теплопотери через окна
    const singleWindowArea = windowWidth * windowHeight;
    const totalWindowArea = singleWindowArea * windowCount;
    const windowU = windowType === 'vitrage' ? heatTransferCoeffs.window_vitrage : heatTransferCoeffs.window_pvc;
    const Q_windows = calcHeatLoss(totalWindowArea, windowU);

    // 2. Теплопотери через фасад (стена минус окна)
    const grossWallArea = facadeLength * floorHeight;
    const netWallArea = Math.max(0, grossWallArea - totalWindowArea);
    const Q_facade = calcHeatLoss(netWallArea, heatTransferCoeffs.facade);

    // 3. Теплопотери через кровлю (только верхний этаж)
    let Q_roof = 0;
    let roofAreaUsed = 0;
    if (isTopFloor && roofArea > 0) {
        roofAreaUsed = roofArea;
        Q_roof = calcHeatLoss(roofArea, heatTransferCoeffs.roof);
    } else if (isTopFloor && floorArea > 0) {
        // Если площадь кровли не задана, используем площадь пола
        roofAreaUsed = floorArea;
        Q_roof = calcHeatLoss(floorArea, heatTransferCoeffs.roof);
    }

    // 4. Суммарные теплопотери
    const Q_total = Q_windows + Q_facade + Q_roof;

    return {
        // Детализация по конструкциям
        windows: {
            count: windowCount,
            singleArea: singleWindowArea,
            totalArea: totalWindowArea,
            U: windowU,
            type: windowType,
            heatLossW: Math.round(Q_windows)
        },
        facade: {
            grossArea: grossWallArea,
            netArea: netWallArea,
            U: heatTransferCoeffs.facade,
            heatLossW: Math.round(Q_facade)
        },
        roof: {
            area: roofAreaUsed,
            U: heatTransferCoeffs.roof,
            heatLossW: Math.round(Q_roof),
            isCalculated: isTopFloor
        },
        // Итого
        total: {
            heatLossW: Math.round(Q_total),
            heatLossKw: Math.round(Q_total) / 1000,
            // Требуемая мощность прибора = теплопотери
            requiredPowerW: Math.round(Q_total),
            requiredPowerKw: Math.round(Q_total) / 1000
        },
        // Параметры расчёта
        params: {
            deltaT: climateParams.deltaT,
            kReserve: K_RESERVE,
            t_outside: climateParams.t_outside,
            t_inside: climateParams.t_inside
        }
    };
}

/**
 * Расчёт требуемой мощности на окно (упрощённый метод)
 * Для случая, когда прибор ставится под каждое окно
 *
 * @param {object} params - Параметры
 * @param {number} params.windowWidth - Ширина окна, м
 * @param {number} params.windowHeight - Высота окна, м
 * @param {string} params.windowType - Тип окна: 'pvc' или 'vitrage'
 * @param {number} params.facadeWidthPerWindow - Ширина участка фасада на одно окно, м
 * @param {number} params.floorHeight - Высота этажа, м
 * @param {boolean} params.isTopFloor - Верхний этаж
 * @param {number} params.roofAreaPerWindow - Площадь кровли на одно окно (верхний этаж)
 * @returns {object} - Требуемая мощность на одно окно/прибор
 */
function getRequiredPowerPerWindow(params) {
    const {
        windowWidth = 1.5,
        windowHeight = 1.5,
        windowType = 'pvc',
        facadeWidthPerWindow = 3.0, // Типовой шаг окон ~3м
        floorHeight = 2.8,
        isTopFloor = false,
        roofAreaPerWindow = 0
    } = params;

    // Площадь окна
    const windowArea = windowWidth * windowHeight;
    const windowU = windowType === 'vitrage' ? heatTransferCoeffs.window_vitrage : heatTransferCoeffs.window_pvc;
    const Q_window = calcHeatLoss(windowArea, windowU);

    // Площадь стены на одно окно (минус окно)
    const wallGrossArea = facadeWidthPerWindow * floorHeight;
    const wallNetArea = Math.max(0, wallGrossArea - windowArea);
    const Q_wall = calcHeatLoss(wallNetArea, heatTransferCoeffs.facade);

    // Кровля (если верхний этаж)
    let Q_roof = 0;
    let roofArea = 0;
    if (isTopFloor) {
        roofArea = roofAreaPerWindow > 0 ? roofAreaPerWindow : facadeWidthPerWindow * 4; // ~4м глубина помещения
        Q_roof = calcHeatLoss(roofArea, heatTransferCoeffs.roof);
    }

    const Q_total = Q_window + Q_wall + Q_roof;

    return {
        windowArea: windowArea,
        windowType: windowType,
        Q_windowW: Math.round(Q_window),
        Q_wallW: Math.round(Q_wall),
        Q_roofW: Math.round(Q_roof),
        totalW: Math.round(Q_total),
        totalKw: Math.round(Q_total) / 1000
    };
}

/**
 * Группировка приборов по классам мощности
 * Мощности уже должны быть округлены до шага (например, 100 Вт)
 *
 * @param {number[]} powers - Массив мощностей в Вт (уже округлённых)
 * @param {number} step - Шаг группировки в Вт (по умолчанию 100)
 * @returns {object[]} - Массив групп { powerClass, label, count }
 */
function groupByPowerClass(powers, step = 100) {
    if (!powers || powers.length === 0) return [];

    // Группируем по точным значениям мощности
    const groups = {};
    for (let p of powers) {
        // Округляем вверх до шага (на случай если не было округлено ранее)
        const powerClass = Math.ceil(p / step) * step;
        const key = powerClass.toString();

        if (!groups[key]) {
            groups[key] = {
                powerClass: powerClass,
                label: `Мощность ${powerClass} Вт`,
                count: 0
            };
        }
        groups[key].count++;
    }

    // Конвертируем в массив и сортируем по мощности
    return Object.values(groups).sort((a, b) => a.powerClass - b.powerClass);
}

/**
 * Группировка приборов по мощностным рядам (диапазонам)
 * Устаревшая функция — оставлена для совместимости
 *
 * @param {number[]} powers - Массив требуемых мощностей в Вт
 * @param {number} step - Шаг группировки в Вт (по умолчанию 100)
 * @returns {object[]} - Массив групп { rangeMin, rangeMax, label, count }
 * @deprecated Используйте groupByPowerClass для группировки по классам
 */
function groupByPowerRange(powers, step = 100) {
    if (!powers || powers.length === 0) return [];

    // Находим мин/макс
    const minPower = Math.min(...powers);
    const maxPower = Math.max(...powers);

    // Округляем границы до шага
    const rangeStart = Math.floor(minPower / step) * step;
    const rangeEnd = Math.ceil(maxPower / step) * step;

    // Создаём группы
    const groups = {};
    for (let p of powers) {
        const rangeMin = Math.floor(p / step) * step;
        const rangeMax = rangeMin + step;
        const key = `${rangeMin}-${rangeMax}`;

        if (!groups[key]) {
            groups[key] = {
                rangeMin: rangeMin,
                rangeMax: rangeMax,
                label: `${rangeMin}–${rangeMax} Вт`,
                count: 0,
                powers: []
            };
        }
        groups[key].count++;
        groups[key].powers.push(p);
    }

    // Конвертируем в массив и сортируем
    return Object.values(groups).sort((a, b) => a.rangeMin - b.rangeMin);
}

/**
 * Расчёт всех приборов для секции здания
 * Универсальный алгоритм без привязки к конкретному каталогу
 *
 * Логика расчёта:
 * - Этаж 1: U_витраж = 1.4 (витражное остекление)
 * - Этажи 2..N-1: U_ПВХ = 1.3, U_фасад = 0.25
 * - Этаж N: + U_кровля = 0.20 (теплопотери через кровлю)
 *
 * Мощность округляется ВВЕРХ до ближайших 100 Вт
 *
 * @param {object} sectionData - Данные секции
 * @param {object} windowParams - Параметры окон
 * @returns {object} - Результаты расчёта с группировкой по классам мощности
 */
function calculateSectionDevices(sectionData, windowParams) {
    const {
        floors = 0,
        apartments = {},
        floorAreas = {},
        windowsParams = {}
    } = sectionData;

    const {
        windowWidth = 1.5,
        windowHeight = 1.5,
        windowsCount = 1,
        windowType = 'pvc'
    } = windowParams || windowsParams;

    const devices = [];
    const floorResults = {};
    let totalPowerW = 0;
    let totalPowerRoundedW = 0;

    for (let floor = 1; floor <= floors; floor++) {
        const isTopFloor = floor === floors;
        const isFirstFloor = floor === 1;
        const nApts = apartments[floor] || 0;
        const floorArea = floorAreas[floor] || 0;

        // Определяем тип окон по этажу:
        // Этаж 1 — витражи (U = 1.4)
        // Этажи 2..N — ПВХ-окна (U = 1.3)
        const currentWindowType = isFirstFloor ? 'vitrage' : 'pvc';

        // Расчёт мощности на одно окно (один прибор под окно)
        const powerPerWindow = getRequiredPowerPerWindow({
            windowWidth: windowWidth,
            windowHeight: windowHeight,
            windowType: currentWindowType,
            facadeWidthPerWindow: 3.0,
            floorHeight: isFirstFloor ? 3.3 : 2.8,
            isTopFloor: isTopFloor,
            roofAreaPerWindow: nApts > 0 && windowsCount > 0
                ? floorArea / (nApts * windowsCount)
                : 0
        });

        // Округление мощности ВВЕРХ до 100 Вт
        const rawPowerW = powerPerWindow.totalW;
        const roundedPowerW = roundPowerUp(rawPowerW, POWER_STEP);

        // Количество приборов на этаже = кол-во квартир × кол-во окон в квартире
        const devicesOnFloor = nApts * windowsCount;

        floorResults[floor] = {
            floor: floor,
            apartments: nApts,
            windowType: currentWindowType,
            windowsPerApt: windowsCount,
            totalDevices: devicesOnFloor,
            // Расчётная мощность (до округления)
            powerPerDeviceRawW: rawPowerW,
            // Округлённая мощность (класс мощности)
            powerPerDeviceW: roundedPowerW,
            powerPerDeviceKw: roundedPowerW / 1000,
            floorTotalPowerW: roundedPowerW * devicesOnFloor,
            floorTotalPowerKw: (roundedPowerW * devicesOnFloor) / 1000,
            isTopFloor: isTopFloor,
            isFirstFloor: isFirstFloor,
            breakdown: powerPerWindow
        };

        // Добавляем каждый прибор в общий список с округлённой мощностью
        for (let i = 0; i < devicesOnFloor; i++) {
            devices.push({
                floor: floor,
                powerW: roundedPowerW,       // Округлённая мощность (класс)
                powerRawW: rawPowerW,        // Исходная расчётная
                windowType: currentWindowType
            });
        }

        totalPowerW += rawPowerW * devicesOnFloor;
        totalPowerRoundedW += roundedPowerW * devicesOnFloor;
    }

    // Группировка по классам мощности (точные значения после округления)
    const powerValues = devices.map(d => d.powerW);
    const grouped = groupByPowerClass(powerValues, POWER_STEP);

    return {
        floors: floorResults,
        devices: devices,
        grouped: grouped,
        summary: {
            totalDevices: devices.length,
            totalPowerW: totalPowerRoundedW,           // Суммарная округлённая
            totalPowerRawW: Math.round(totalPowerW),   // Суммарная расчётная
            totalPowerKw: totalPowerRoundedW / 1000,
            minPowerW: powerValues.length > 0 ? Math.min(...powerValues) : 0,
            maxPowerW: powerValues.length > 0 ? Math.max(...powerValues) : 0,
            avgPowerW: devices.length > 0 ? Math.round(totalPowerRoundedW / devices.length) : 0
        },
        params: {
            climateParams: { ...climateParams },
            heatTransferCoeffs: { ...heatTransferCoeffs },
            kReserve: K_RESERVE,
            powerStep: POWER_STEP
        },
        // Примечание для спецификации
        note: 'Расчётная мощность приведена к температурному напору системы. ' +
              'Выбор габаритов приборов (300/500 мм) осуществляется поставщиком ' +
              'при сохранении расчётной мощности.'
    };
}

/**
 * Пересчёт паспортной мощности прибора на фактический температурный режим
 * Использует логарифмический температурный напор (LMTD)
 *
 * @param {number} nominalPowerW - Паспортная мощность при номинальных условиях, Вт
 * @param {number} t_supply - Фактическая температура подачи, °C
 * @param {number} t_return - Фактическая температура обратки, °C
 * @param {number} t_room - Температура в помещении, °C
 * @returns {number} - Фактическая мощность, Вт
 */
function recalcPowerByTemp(nominalPowerW, t_supply = 85, t_return = 60, t_room = 20) {
    // Номинальный логарифмический температурный напор (EN 442: 75/65/20)
    const dt1_nom = NOMINAL_CONDITIONS.t_supply - NOMINAL_CONDITIONS.t_room; // 55
    const dt2_nom = NOMINAL_CONDITIONS.t_return - NOMINAL_CONDITIONS.t_room; // 45
    const LMTD_nom = (dt1_nom - dt2_nom) / Math.log(dt1_nom / dt2_nom);

    // Фактический логарифмический температурный напор
    const dt1_fact = t_supply - t_room;
    const dt2_fact = t_return - t_room;

    // Защита от деления на ноль
    if (dt1_fact <= 0 || dt2_fact <= 0 || dt1_fact === dt2_fact) {
        return 0;
    }

    const LMTD_fact = (dt1_fact - dt2_fact) / Math.log(dt1_fact / dt2_fact);

    // Коэффициент пересчёта (показатель степени n ≈ 1.3 для радиаторов)
    const n = 1.3;
    const correctionFactor = Math.pow(LMTD_fact / LMTD_nom, n);

    return Math.round(nominalPowerW * correctionFactor);
}

/**
 * Формирование спецификации для тендера
 * Группировка по классам мощности (без привязки к конкретному каталогу)
 *
 * @param {object} calculationResult - Результат calculateSectionDevices
 * @returns {string} - Текстовая спецификация
 */
function generateSpecification(calculationResult) {
    const { grouped, summary, params, note } = calculationResult;

    let spec = '═══════════════════════════════════════════════════════════════\n';
    spec += '         СПЕЦИФИКАЦИЯ ПРИБОРОВ ОТОПЛЕНИЯ (Стадия «П»)\n';
    spec += '═══════════════════════════════════════════════════════════════\n\n';

    spec += '▌ РАСЧЁТНЫЕ ПАРАМЕТРЫ:\n';
    spec += `  • Наружная температура: ${params.climateParams.t_outside}°C\n`;
    spec += `  • Внутренняя температура: ${params.climateParams.t_inside}°C\n`;
    spec += `  • Расчётный перепад ΔT: ${params.climateParams.deltaT}°C\n`;
    spec += `  • Коэффициент запаса: ${params.kReserve}\n`;
    spec += `  • Шаг округления мощности: ${params.powerStep || 100} Вт\n\n`;

    spec += '▌ КОЭФФИЦИЕНТЫ ТЕПЛОПЕРЕДАЧИ U (Вт/м²·К):\n';
    spec += `  • ПВХ-окна (этажи 2..N): ${params.heatTransferCoeffs.window_pvc}\n`;
    spec += `  • Витражи (этаж 1): ${params.heatTransferCoeffs.window_vitrage}\n`;
    spec += `  • Фасад: ${params.heatTransferCoeffs.facade}\n`;
    spec += `  • Кровля (этаж N): ${params.heatTransferCoeffs.roof}\n\n`;

    spec += '───────────────────────────────────────────────────────────────\n';
    spec += '▌ ПОТРЕБНОСТЬ В ПРИБОРАХ ПО КЛАССАМ МОЩНОСТИ:\n';
    spec += '───────────────────────────────────────────────────────────────\n\n';

    grouped.forEach(group => {
        const bar = '█'.repeat(Math.min(group.count, 30));
        // Формат: "Мощность 900 Вт — 42 шт."
        const label = `${group.powerClass} Вт`;
        spec += `  ${label.padEnd(12)} — ${String(group.count).padStart(3)} шт. │ ${bar}\n`;
    });

    spec += '\n───────────────────────────────────────────────────────────────\n';
    spec += '▌ ИТОГО:\n';
    spec += '───────────────────────────────────────────────────────────────\n';
    spec += `  • Всего приборов: ${summary.totalDevices} шт.\n`;
    spec += `  • Суммарная мощность: ${summary.totalPowerKw.toFixed(2)} кВт\n`;
    spec += `  • Диапазон мощностей: ${summary.minPowerW}–${summary.maxPowerW} Вт\n`;
    spec += `  • Средняя мощность: ${summary.avgPowerW} Вт\n`;

    // Примечание о выборе габаритов
    if (note) {
        spec += '\n───────────────────────────────────────────────────────────────\n';
        spec += '▌ ПРИМЕЧАНИЕ:\n';
        spec += '───────────────────────────────────────────────────────────────\n';
        spec += `  ${note}\n`;
    }

    spec += '═══════════════════════════════════════════════════════════════\n';

    return spec;
}

/**
 * Обновление климатических параметров
 */
function setClimateParams(t_outside, t_inside) {
    climateParams.t_outside = t_outside;
    climateParams.t_inside = t_inside;
}

/**
 * Обновление коэффициентов теплопередачи
 */
function setHeatTransferCoeffs(coeffs) {
    Object.assign(heatTransferCoeffs, coeffs);
}

/**
 * Обновление параметров системы отопления
 */
function setHeatingSystemParams(t_supply, t_return, t_room = 20) {
    heatingSystemParams.t_supply = t_supply;
    heatingSystemParams.t_return = t_return;
    heatingSystemParams.t_room = t_room;
}

// ========== ЭКСПОРТ ДЛЯ ИСПОЛЬЗОВАНИЯ В app.js ==========
// Если используется как модуль ES6, раскомментируйте:
// export { ... }

// Для использования в браузере без модулей — глобальные функции уже доступны
