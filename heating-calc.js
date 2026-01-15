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
