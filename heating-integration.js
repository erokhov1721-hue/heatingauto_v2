/**
 * Интеграция модуля физического расчёта теплопотерь с основным приложением
 * Подключить ПОСЛЕ heating-calc.js и ПЕРЕД основным app.js
 */

// ========== ИНИЦИАЛИЗАЦИЯ UI ДЛЯ КЛИМАТИЧЕСКИХ ПАРАМЕТРОВ ==========

/**
 * Создаёт HTML-блок с климатическими параметрами (Стадия П) — Apple Style
 */
function createClimateParamsUI() {
    const html = `
    <div class="climate-params"
         style="background: #fafafa; border-radius: 12px; padding: 20px 24px; margin-bottom: 16px; border: 1px solid #e5e5e5;">
        <h3 style="color: #1d1d1f; margin-bottom: 16px; font-size: 15px; font-weight: 600;">
            Климатические параметры (Стадия «П»)
        </h3>
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 16px;">
            <div style="display: flex; align-items: center; gap: 10px;">
                <label style="color: #86868b; font-weight: 500; white-space: nowrap; font-size: 13px;">t<sub>нар</sub>:</label>
                <input type="number" id="t_outside" value="-26" step="1" min="-50" max="0"
                       oninput="updateClimateAndRecalc()"
                       style="width: 70px; padding: 8px 12px; border: 1px solid #e5e5e5; border-radius: 8px; font-size: 14px; font-family: inherit;">
                <span style="color: #86868b; font-size: 13px;">°C</span>
            </div>
            <div style="display: flex; align-items: center; gap: 10px;">
                <label style="color: #86868b; font-weight: 500; white-space: nowrap; font-size: 13px;">t<sub>внутр</sub>:</label>
                <input type="number" id="t_inside_calc" value="20" step="1" min="18" max="25"
                       oninput="updateClimateAndRecalc()"
                       style="width: 70px; padding: 8px 12px; border: 1px solid #e5e5e5; border-radius: 8px; font-size: 14px; font-family: inherit;">
                <span style="color: #86868b; font-size: 13px;">°C</span>
            </div>
            <div style="display: flex; align-items: center; gap: 10px;">
                <label style="color: #86868b; font-weight: 500; white-space: nowrap; font-size: 13px;">ΔT<sub>расч</sub>:</label>
                <span id="deltaT_display" style="color: #1d1d1f; font-weight: 600; font-size: 15px; background: #fff; padding: 6px 12px; border-radius: 6px; border: 1px solid #e5e5e5;">46°C</span>
            </div>
            <div style="display: flex; align-items: center; gap: 10px;">
                <label style="color: #86868b; font-weight: 500; white-space: nowrap; font-size: 13px;">k<sub>запас</sub>:</label>
                <input type="number" id="k_reserve" value="1.2" step="0.05" min="1.0" max="1.5"
                       oninput="updateClimateAndRecalc()"
                       style="width: 70px; padding: 8px 12px; border: 1px solid #e5e5e5; border-radius: 8px; font-size: 14px; font-family: inherit;">
            </div>
        </div>
        <div style="margin-top: 12px; padding: 10px 14px; background: #fff; border-radius: 8px; font-size: 13px; color: #86868b; border: 1px solid #f0f0f0;">
            <strong style="color: #1d1d1f;">Формула:</strong> Q = S × U × ΔT × k<sub>запас</sub>
        </div>
    </div>
    `;
    return html;
}

/**
 * Создаёт HTML-блок для вывода спецификации мощностей — Apple Style
 */
function createPowerSpecificationUI() {
    return `
    <div class="power-specification"
         style="background: #fafafa; border-radius: 12px; padding: 20px 24px; margin-top: 20px; border: 1px solid #e5e5e5;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px;">
            <h3 style="color: #1d1d1f; margin: 0; font-size: 15px; font-weight: 600;">
                Спецификация мощностей приборов (Стадия «П»)
            </h3>
            <button onclick="exportPowerSpecification()"
                    style="background: #1d1d1f; color: #fff; padding: 8px 16px; border: none; border-radius: 8px; cursor: pointer; font-size: 13px; font-weight: 500; font-family: inherit; transition: opacity 0.2s;"
                    onmouseover="this.style.opacity='0.8'" onmouseout="this.style.opacity='1'">
                Экспорт спецификации
            </button>
        </div>
        <div id="powerSpecContent" style="font-family: 'SF Mono', 'Consolas', 'Monaco', monospace; font-size: 13px; white-space: pre-wrap; background: #fff; padding: 16px; border-radius: 8px; max-height: 400px; overflow-y: auto; border: 1px solid #e5e5e5; color: #1d1d1f;">
            Нажмите "Рассчитать" для получения спецификации...
        </div>
    </div>
    `;
}

/**
 * Создаёт визуальную диаграмму мощностей — Apple Style
 */
function createPowerChart(grouped) {
    if (!grouped || grouped.length === 0) return '<p style="color: #86868b;">Нет данных для отображения</p>';

    const maxCount = Math.max(...grouped.map(g => g.count));

    let html = '<div style="margin-top: 16px;">';
    html += '<h4 style="color: #1d1d1f; margin-bottom: 12px; font-size: 14px; font-weight: 600;">Распределение по мощностным рядам:</h4>';

    grouped.forEach(group => {
        const barWidth = Math.round((group.count / maxCount) * 100);
        html += `
        <div style="display: flex; align-items: center; margin-bottom: 10px; gap: 12px;">
            <span style="min-width: 120px; font-weight: 600; color: #1d1d1f; font-size: 13px;">${group.label}</span>
            <div style="flex: 1; background: #e5e5e5; border-radius: 4px; height: 20px; position: relative;">
                <div style="width: ${barWidth}%; background: #1d1d1f; height: 100%; border-radius: 4px; transition: width 0.3s;"></div>
            </div>
            <span style="min-width: 55px; text-align: right; font-weight: 600; color: #1d1d1f; font-size: 13px;">${group.count} шт.</span>
        </div>
        `;
    });

    html += '</div>';
    return html;
}

// ========== ОБРАБОТЧИКИ СОБЫТИЙ ==========

/**
 * Обновляет климатические параметры и пересчитывает
 */
function updateClimateAndRecalc() {
    const t_outside = parseFloat(document.getElementById('t_outside')?.value) || -26;
    const t_inside = parseFloat(document.getElementById('t_inside_calc')?.value) || 20;

    // Обновляем отображение ΔT
    const deltaT = t_inside - t_outside;
    const deltaTDisplay = document.getElementById('deltaT_display');
    if (deltaTDisplay) {
        deltaTDisplay.textContent = `${deltaT}°C`;
    }

    // Обновляем параметры в модуле расчёта
    if (typeof setClimateParams === 'function') {
        setClimateParams(t_outside, t_inside);
    }

    // Пересчитываем
    if (typeof autoCalculate === 'function') {
        autoCalculate();
    }
}

/**
 * Обновляет коэффициенты теплопередачи и пересчитывает
 */
function updateHeatTransferAndRecalc() {
    const coeffs = {
        window_pvc: parseFloat(document.getElementById('U_window_pvc')?.value) || 1.3,
        window_vitrage: parseFloat(document.getElementById('U_window_vitrage')?.value) || 1.4,
        facade: parseFloat(document.getElementById('U_facade')?.value) || 0.25,
        roof: parseFloat(document.getElementById('U_roof')?.value) || 0.20
    };

    // Обновляем коэффициенты в модуле расчёта
    if (typeof setHeatTransferCoeffs === 'function') {
        setHeatTransferCoeffs(coeffs);
    }

    // Пересчитываем
    if (typeof autoCalculate === 'function') {
        autoCalculate();
    }
}

// ========== РАСЧЁТ ТЕПЛОПОТЕРЬ ПО ФИЗИЧЕСКОЙ МОДЕЛИ ==========

/**
 * Расчёт теплопотерь для этажа по физической модели
 * Заменяет старую формулу с фиксированными 50 Вт/м²
 *
 * @param {object} params - Параметры расчёта
 * @returns {object} - Детализированный результат
 */
function calculateFloorHeatLossPhysical(params) {
    const {
        floorArea = 0,           // Площадь пола этажа, м²
        floorHeight = 2.8,       // Высота этажа, м
        windowWidth = 1.5,       // Ширина окна, м
        windowHeight = 1.5,      // Высота окна, м
        windowsCount = 1,        // Кол-во окон на квартиру
        apartmentsCount = 0,     // Кол-во квартир на этаже
        isFirstFloor = false,    // Первый этаж (витражи)
        isTopFloor = false,      // Верхний этаж (кровля)
        facadeLengthPerApt = 6   // Длина фасада на квартиру, м
    } = params;

    // Получаем параметры из UI или используем значения по умолчанию
    const t_outside = parseFloat(document.getElementById('t_outside')?.value) || -26;
    const t_inside = parseFloat(document.getElementById('t_inside_calc')?.value) || 20;
    const deltaT = t_inside - t_outside;
    const kReserve = parseFloat(document.getElementById('k_reserve')?.value) || 1.2;

    const U_window = isFirstFloor
        ? (parseFloat(document.getElementById('U_window_vitrage')?.value) || 1.4)
        : (parseFloat(document.getElementById('U_window_pvc')?.value) || 1.3);
    const U_facade = parseFloat(document.getElementById('U_facade')?.value) || 0.25;
    const U_roof = parseFloat(document.getElementById('U_roof')?.value) || 0.20;

    // Расчёт площадей
    const totalWindows = apartmentsCount * windowsCount;
    const singleWindowArea = windowWidth * windowHeight;
    const totalWindowArea = singleWindowArea * totalWindows;

    const grossWallArea = facadeLengthPerApt * apartmentsCount * floorHeight;
    const netWallArea = Math.max(0, grossWallArea - totalWindowArea);

    // Площадь кровли (для верхнего этажа)
    const roofArea = isTopFloor ? floorArea : 0;

    // Расчёт теплопотерь: Q = S × U × ΔT × k_запас
    const Q_windows = totalWindowArea * U_window * deltaT * kReserve;
    const Q_facade = netWallArea * U_facade * deltaT * kReserve;
    const Q_roof = roofArea * U_roof * deltaT * kReserve;

    const Q_total = Q_windows + Q_facade + Q_roof;

    return {
        // Теплопотери в Вт
        Q_windowsW: Math.round(Q_windows),
        Q_facadeW: Math.round(Q_facade),
        Q_roofW: Math.round(Q_roof),
        Q_totalW: Math.round(Q_total),
        Q_totalKw: Math.round(Q_total) / 1000,

        // Площади
        windowArea: totalWindowArea,
        wallArea: netWallArea,
        roofArea: roofArea,

        // Параметры
        windowType: isFirstFloor ? 'vitrage' : 'pvc',
        U_window: U_window,
        U_facade: U_facade,
        U_roof: U_roof,
        deltaT: deltaT,
        kReserve: kReserve,

        // Приборы
        devicesCount: totalWindows,  // 1 прибор на окно
        powerPerDeviceW: totalWindows > 0 ? Math.round(Q_total / totalWindows) : 0
    };
}

/**
 * Расчёт всех приборов для здания и формирование спецификации
 * Универсальный алгоритм без привязки к каталогу
 *
 * Мощность округляется ВВЕРХ до ближайших 100 Вт
 */
function calculateBuildingDevicesSpec() {
    if (typeof sectionsData === 'undefined') return null;

    const POWER_STEP = 100; // Шаг округления мощности
    const allDevices = [];
    const sectionResults = {};

    // Получаем параметры окон
    const windowWidth = parseFloat(document.getElementById('globalWindowWidth')?.value) ||
                        globalWindowsParams?.windowWidth || 1.5;
    const windowHeight = parseFloat(document.getElementById('globalWindowHeight')?.value) ||
                         globalWindowsParams?.windowHeight || 1.5;
    const windowsCount = parseInt(document.getElementById('globalWindowsCount')?.value) ||
                         globalWindowsParams?.windowsCount || 1;

    for (let s in sectionsData) {
        const section = sectionsData[s];
        const floors = section.floors || 0;
        const floorResults = {};

        for (let floor = 1; floor <= floors; floor++) {
            const isFirstFloor = floor === 1;
            const isTopFloor = floor === floors;
            const apartmentsCount = section.apartments?.[floor] || 0;
            const floorArea = section.floorAreas?.[floor] || 0;

            // Высота этажа
            const floorHeight = isFirstFloor
                ? (parseFloat(document.getElementById('firstFloorHeight')?.value) || 3.3)
                : (parseFloat(document.getElementById('floorHeight')?.value) || 2.8);

            const result = calculateFloorHeatLossPhysical({
                floorArea: floorArea,
                floorHeight: floorHeight,
                windowWidth: windowWidth,
                windowHeight: windowHeight,
                windowsCount: windowsCount,
                apartmentsCount: apartmentsCount,
                isFirstFloor: isFirstFloor,
                isTopFloor: isTopFloor,
                facadeLengthPerApt: 6
            });

            // Округление мощности ВВЕРХ до 100 Вт
            const rawPowerW = result.powerPerDeviceW;
            const roundedPowerW = Math.ceil(rawPowerW / POWER_STEP) * POWER_STEP;

            floorResults[floor] = {
                ...result,
                powerPerDeviceRawW: rawPowerW,
                powerPerDeviceW: roundedPowerW
            };

            // Добавляем приборы в общий список с округлённой мощностью
            for (let i = 0; i < result.devicesCount; i++) {
                allDevices.push({
                    section: s,
                    floor: floor,
                    powerW: roundedPowerW,       // Округлённая мощность (класс)
                    powerRawW: rawPowerW,        // Исходная расчётная
                    windowType: result.windowType
                });
            }
        }

        sectionResults[s] = {
            floors: floorResults,
            totalDevices: Object.values(floorResults).reduce((sum, f) => sum + f.devicesCount, 0),
            totalPowerKw: Object.values(floorResults).reduce((sum, f) => sum + f.Q_totalKw, 0)
        };
    }

    // Группировка по классам мощности (используем groupByPowerClass если доступна)
    const powerValues = allDevices.map(d => d.powerW).filter(p => p > 0);
    const grouped = typeof groupByPowerClass === 'function'
        ? groupByPowerClass(powerValues, POWER_STEP)
        : groupByPowerRange(powerValues, POWER_STEP);

    const totalPowerW = powerValues.reduce((sum, p) => sum + p, 0);

    return {
        sections: sectionResults,
        devices: allDevices,
        grouped: grouped,
        summary: {
            totalDevices: allDevices.length,
            totalPowerW: totalPowerW,
            totalPowerKw: totalPowerW / 1000,
            minPowerW: powerValues.length > 0 ? Math.min(...powerValues) : 0,
            maxPowerW: powerValues.length > 0 ? Math.max(...powerValues) : 0,
            avgPowerW: powerValues.length > 0 ? Math.round(totalPowerW / powerValues.length) : 0
        },
        note: 'Расчётная мощность приведена к температурному напору системы. ' +
              'Выбор габаритов приборов (300/500 мм) осуществляется поставщиком ' +
              'при сохранении расчётной мощности.'
    };
}

/**
 * Обновляет отображение спецификации мощностей
 * Группировка по классам мощности (без привязки к каталогу)
 */
function updatePowerSpecificationDisplay() {
    const specContent = document.getElementById('powerSpecContent');
    if (!specContent) return;

    const result = calculateBuildingDevicesSpec();
    if (!result || result.devices.length === 0) {
        specContent.innerHTML = '<p style="color: #86868b;">Заполните данные секций для расчёта спецификации</p>';
        return;
    }

    // Формируем текстовую спецификацию — Apple Style
    let html = '';

    // Параметры расчёта
    const t_outside = document.getElementById('t_outside')?.value || -26;
    const t_inside = document.getElementById('t_inside_calc')?.value || 20;
    const kReserve = document.getElementById('k_reserve')?.value || 1.2;

    html += `<div style="margin-bottom: 16px; padding: 12px 14px; background: #f5f5f7; border-radius: 8px; border: 1px solid #e5e5e5;">
        <strong style="color: #1d1d1f;">Расчётные параметры:</strong><br>
        <span style="color: #86868b;">t<sub>нар</sub> = ${t_outside}°C, t<sub>внутр</sub> = ${t_inside}°C, ΔT = ${t_inside - t_outside}°C, k<sub>запас</sub> = ${kReserve}</span>
    </div>`;

    // Таблица мощностей по классам
    html += `<table style="width: 100%; border-collapse: collapse; margin-bottom: 16px;">
        <thead>
            <tr style="background: #1d1d1f; color: #fff;">
                <th style="padding: 10px 12px; text-align: left; font-weight: 500; font-size: 13px;">Класс мощности (Вт)</th>
                <th style="padding: 10px 12px; text-align: center; font-weight: 500; font-size: 13px;">Количество</th>
                <th style="padding: 10px 12px; text-align: left; font-weight: 500; font-size: 13px;">Визуализация</th>
            </tr>
        </thead>
        <tbody>`;

    const maxCount = Math.max(...result.grouped.map(g => g.count));
    result.grouped.forEach((group, index) => {
        const barWidth = Math.round((group.count / maxCount) * 100);
        const bgColor = index % 2 === 0 ? '#fafafa' : '#fff';
        // Формат: "Мощность 900 Вт — 42 шт."
        const powerLabel = group.powerClass ? `${group.powerClass} Вт` : group.label;
        html += `
            <tr style="background: ${bgColor};">
                <td style="padding: 10px 12px; border-bottom: 1px solid #e5e5e5; font-weight: 600; color: #1d1d1f; font-size: 13px;">${powerLabel}</td>
                <td style="padding: 10px 12px; border-bottom: 1px solid #e5e5e5; text-align: center; font-weight: 600; color: #1d1d1f; font-size: 13px;">${group.count} шт.</td>
                <td style="padding: 10px 12px; border-bottom: 1px solid #e5e5e5;">
                    <div style="width: ${barWidth}%; background: #1d1d1f; height: 16px; border-radius: 4px;"></div>
                </td>
            </tr>`;
    });

    html += `</tbody></table>`;

    // Итоги
    html += `<div style="padding: 14px 16px; background: #1d1d1f; color: #fff; border-radius: 10px; margin-bottom: 16px;">
        <strong style="font-size: 14px;">ИТОГО:</strong><br>
        <span style="color: #d1d1d6;">• Всего приборов: <strong style="color: #fff;">${result.summary.totalDevices} шт.</strong></span><br>
        <span style="color: #d1d1d6;">• Суммарная мощность: <strong style="color: #fff;">${result.summary.totalPowerKw.toFixed(2)} кВт</strong></span><br>
        <span style="color: #d1d1d6;">• Диапазон: ${result.summary.minPowerW} – ${result.summary.maxPowerW} Вт</span><br>
        <span style="color: #d1d1d6;">• Средняя мощность: ${result.summary.avgPowerW} Вт</span>
    </div>`;

    // Примечание о выборе габаритов поставщиком
    html += `<div style="padding: 12px 14px; background: #f5f5f7; border-radius: 8px; border: 1px solid #e5e5e5; font-size: 12px; color: #86868b;">
        <strong style="color: #1d1d1f;">Примечание:</strong> Расчётная мощность приведена к температурному напору системы.
        Выбор габаритов приборов (300/500 мм) осуществляется поставщиком при сохранении расчётной мощности.
    </div>`;

    specContent.innerHTML = html;
}

/**
 * Экспорт спецификации мощностей
 * Группировка по классам мощности (универсальный формат)
 */
function exportPowerSpecification() {
    const result = calculateBuildingDevicesSpec();
    if (!result || result.devices.length === 0) {
        alert('Нет данных для экспорта. Заполните данные секций.');
        return;
    }

    // Формируем текст для экспорта
    let text = '═══════════════════════════════════════════════════════════════\n';
    text += '         СПЕЦИФИКАЦИЯ ПРИБОРОВ ОТОПЛЕНИЯ (Стадия «П»)\n';
    text += '═══════════════════════════════════════════════════════════════\n\n';

    const t_outside = document.getElementById('t_outside')?.value || -26;
    const t_inside = document.getElementById('t_inside_calc')?.value || 20;
    const kReserve = document.getElementById('k_reserve')?.value || 1.2;

    text += '▌ РАСЧЁТНЫЕ ПАРАМЕТРЫ:\n';
    text += `  • Наружная температура: ${t_outside}°C\n`;
    text += `  • Внутренняя температура: ${t_inside}°C\n`;
    text += `  • Расчётный перепад ΔT: ${t_inside - t_outside}°C\n`;
    text += `  • Коэффициент запаса: ${kReserve}\n`;
    text += `  • Шаг округления мощности: 100 Вт\n\n`;

    text += '▌ КОЭФФИЦИЕНТЫ ТЕПЛОПЕРЕДАЧИ U (Вт/м²·К):\n';
    text += `  • ПВХ-окна (этажи 2..N): ${document.getElementById('U_window_pvc')?.value || 1.3}\n`;
    text += `  • Витражи (этаж 1): ${document.getElementById('U_window_vitrage')?.value || 1.4}\n`;
    text += `  • Фасад: ${document.getElementById('U_facade')?.value || 0.25}\n`;
    text += `  • Кровля (этаж N): ${document.getElementById('U_roof')?.value || 0.20}\n\n`;

    text += '───────────────────────────────────────────────────────────────\n';
    text += '▌ ПОТРЕБНОСТЬ В ПРИБОРАХ ПО КЛАССАМ МОЩНОСТИ:\n';
    text += '───────────────────────────────────────────────────────────────\n\n';

    result.grouped.forEach(group => {
        const bar = '█'.repeat(Math.min(Math.round(group.count / 2), 30));
        // Формат для тендера: "Прибор отопительный стальной, расчетная мощность [X] Вт"
        const powerValue = group.powerClass || parseInt(group.label);
        const fullName = `Прибор отопительный стальной, расчетная мощность ${powerValue} Вт`;
        text += `  ${fullName}\n`;
        text += `    Количество: ${group.count} шт. │ ${bar}\n\n`;
    });

    text += '\n───────────────────────────────────────────────────────────────\n';
    text += '▌ ИТОГО:\n';
    text += '───────────────────────────────────────────────────────────────\n';
    text += `  • Всего приборов: ${result.summary.totalDevices} шт.\n`;
    text += `  • Суммарная мощность: ${result.summary.totalPowerKw.toFixed(2)} кВт\n`;
    text += `  • Диапазон мощностей: ${result.summary.minPowerW}–${result.summary.maxPowerW} Вт\n`;
    text += `  • Средняя мощность: ${result.summary.avgPowerW} Вт\n`;

    text += '\n───────────────────────────────────────────────────────────────\n';
    text += '▌ ПРИМЕЧАНИЕ:\n';
    text += '───────────────────────────────────────────────────────────────\n';
    text += '  Расчётная мощность приведена к температурному напору системы.\n';
    text += '  Выбор габаритов приборов (300/500 мм) осуществляется поставщиком\n';
    text += '  при сохранении расчётной мощности.\n';
    text += '═══════════════════════════════════════════════════════════════\n';

    // Скачиваем файл
    const blob = new Blob([text], { type: 'text/plain; charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Спецификация_мощностей_${new Date().toISOString().slice(0,10)}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

// ========== ИНИЦИАЛИЗАЦИЯ ПРИ ЗАГРУЗКЕ ==========

/**
 * Вставляет UI элементы на страницу
 */
function initializeHeatingCalcUI() {
    // Вставляем климатические параметры в специальный контейнер
    const climateContainer = document.getElementById('climate-params-container');
    if (climateContainer) {
        climateContainer.innerHTML = createClimateParamsUI();
    } else {
        // Fallback: вставка после system-params (если контейнер не найден)
        const systemParams = document.querySelector('.system-params');
        if (systemParams && systemParams.parentNode) {
            const climateDiv = document.createElement('div');
            climateDiv.innerHTML = createClimateParamsUI();
            systemParams.parentNode.insertBefore(climateDiv, systemParams.nextSibling);
        }
    }

    // Вставляем коэффициенты теплопередачи в специальный контейнер
    const heatTransferContainer = document.getElementById('heat-transfer-container');
    if (heatTransferContainer) {
        heatTransferContainer.innerHTML = createHeatTransferUI();
    }

    // Вставляем блок выбора параметров радиатора
    const radiatorContainer = document.getElementById('radiator-params-container');
    if (radiatorContainer) {
        radiatorContainer.innerHTML = createRadiatorSelectorUI();
    } else {
        // Fallback: добавляем после heat-transfer-container
        const heatTransfer = document.querySelector('.heat-transfer-coeffs');
        if (heatTransfer && heatTransfer.parentNode) {
            const radiatorDiv = document.createElement('div');
            radiatorDiv.id = 'radiator-params-container';
            radiatorDiv.innerHTML = createRadiatorSelectorUI();
            heatTransfer.parentNode.insertBefore(radiatorDiv, heatTransfer.nextSibling);
        }
    }

    // Находим место для вставки спецификации (в блоке results)
    const resultsContent = document.getElementById('resultsContent');
    if (resultsContent) {
        // Создаём контейнер для спецификации
        const specDiv = document.createElement('div');
        specDiv.id = 'powerSpecificationContainer';
        specDiv.innerHTML = createRadiatorSpecificationUI();
        resultsContent.appendChild(specDiv);
    }

    console.log('HeatingCalc UI initialized with radiator sizing');
}

/**
 * Создаёт HTML-блок для вывода спецификации радиаторов — Apple Style
 */
function createRadiatorSpecificationUI() {
    return `
    <div class="radiator-specification"
         style="background: #fafafa; border-radius: 12px; padding: 20px 24px; margin-top: 20px; border: 1px solid #e5e5e5;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px;">
            <h3 style="color: #1d1d1f; margin: 0; font-size: 15px; font-weight: 600;">
                Спецификация радиаторов (Стадия «П»)
            </h3>
            <button onclick="exportRadiatorSpecification()"
                    style="background: #1d1d1f; color: #fff; padding: 8px 16px; border: none; border-radius: 8px; cursor: pointer; font-size: 13px; font-weight: 500; font-family: inherit; transition: opacity 0.2s;"
                    onmouseover="this.style.opacity='0.8'" onmouseout="this.style.opacity='1'">
                Экспорт спецификации
            </button>
        </div>
        <div id="powerSpecContent" style="font-family: 'SF Mono', 'Consolas', 'Monaco', monospace; font-size: 13px; white-space: pre-wrap; background: #fff; padding: 16px; border-radius: 8px; max-height: 400px; overflow-y: auto; border: 1px solid #e5e5e5; color: #1d1d1f;">
            Нажмите "Рассчитать" для получения спецификации...
        </div>
    </div>
    `;
}

/**
 * Создаёт HTML-блок с коэффициентами теплопередачи — Apple Style
 */
function createHeatTransferUI() {
    return `
    <div class="heat-transfer-coeffs"
         style="background: #fafafa; border-radius: 12px; padding: 20px 24px; margin-bottom: 16px; border: 1px solid #e5e5e5;">
        <h3 style="color: #1d1d1f; margin-bottom: 16px; font-size: 15px; font-weight: 600;">
            Коэффициенты теплопередачи U (Вт/м²·К)
        </h3>
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 16px;">
            <div style="display: flex; align-items: center; gap: 10px;">
                <label style="color: #86868b; font-weight: 500; white-space: nowrap; font-size: 13px;">ПВХ-окна:</label>
                <input type="number" id="U_window_pvc" value="1.3" step="0.1" min="0.5" max="3.0"
                       oninput="updateHeatTransferAndRecalc()"
                       style="width: 70px; padding: 8px 12px; border: 1px solid #e5e5e5; border-radius: 8px; font-size: 14px; font-family: inherit;">
            </div>
            <div style="display: flex; align-items: center; gap: 10px;">
                <label style="color: #86868b; font-weight: 500; white-space: nowrap; font-size: 13px;">Витражи:</label>
                <input type="number" id="U_window_vitrage" value="1.4" step="0.1" min="0.5" max="3.0"
                       oninput="updateHeatTransferAndRecalc()"
                       style="width: 70px; padding: 8px 12px; border: 1px solid #e5e5e5; border-radius: 8px; font-size: 14px; font-family: inherit;">
            </div>
            <div style="display: flex; align-items: center; gap: 10px;">
                <label style="color: #86868b; font-weight: 500; white-space: nowrap; font-size: 13px;">Фасад:</label>
                <input type="number" id="U_facade" value="0.25" step="0.01" min="0.1" max="1.0"
                       oninput="updateHeatTransferAndRecalc()"
                       style="width: 70px; padding: 8px 12px; border: 1px solid #e5e5e5; border-radius: 8px; font-size: 14px; font-family: inherit;">
            </div>
            <div style="display: flex; align-items: center; gap: 10px;">
                <label style="color: #86868b; font-weight: 500; white-space: nowrap; font-size: 13px;">Кровля:</label>
                <input type="number" id="U_roof" value="0.20" step="0.01" min="0.1" max="1.0"
                       oninput="updateHeatTransferAndRecalc()"
                       style="width: 70px; padding: 8px 12px; border: 1px solid #e5e5e5; border-radius: 8px; font-size: 14px; font-family: inherit;">
            </div>
        </div>
    </div>
    `;
}

// ========== РАСЧЁТ С ПОДБОРОМ ТИПОРАЗМЕРА РАДИАТОРА ==========

/**
 * Глобальные настройки подбора радиаторов
 */
let radiatorSelectionParams = {
    targetType: 22,       // Предпочтительный тип (22, 21, 11, 10, 33)
    targetHeight: 500,    // Предпочтительная высота (300, 500, 600, 900)
    autoSelect: false     // Автоматический подбор оптимального типоразмера
};

/**
 * Расчёт спецификации с конкретными типоразмерами радиаторов
 * Использует calculateRadiatorSize() для подбора длины
 *
 * @returns {object} - Спецификация с типоразмерами радиаторов
 */
function calculateBuildingRadiatorsSpec() {
    if (typeof sectionsData === 'undefined') return null;
    if (typeof calculateRadiatorSize !== 'function') {
        console.warn('Функция calculateRadiatorSize недоступна');
        return calculateBuildingDevicesSpec(); // Fallback
    }

    const allRadiators = [];
    const sectionResults = {};

    // Получаем параметры окон
    const windowWidth = parseFloat(document.getElementById('globalWindowWidth')?.value) ||
                        globalWindowsParams?.windowWidth || 1.5;
    const windowHeight = parseFloat(document.getElementById('globalWindowHeight')?.value) ||
                         globalWindowsParams?.windowHeight || 1.5;
    const windowsCount = parseInt(document.getElementById('globalWindowsCount')?.value) ||
                         globalWindowsParams?.windowsCount || 1;

    // Получаем параметры подбора радиаторов
    const targetType = parseInt(document.getElementById('radiatorType')?.value) ||
                       radiatorSelectionParams.targetType;
    const targetHeight = parseInt(document.getElementById('radiatorHeight')?.value) ||
                         radiatorSelectionParams.targetHeight;

    // Температурный режим системы
    const t_supply = parseFloat(document.getElementById('t_supply')?.value) || 85;
    const t_return = parseFloat(document.getElementById('t_return')?.value) || 60;
    const t_room = parseFloat(document.getElementById('t_inside_calc')?.value) || 20;

    const tempOptions = { t_supply, t_return, t_room };

    for (let s in sectionsData) {
        const section = sectionsData[s];
        const floors = section.floors || 0;
        const floorResults = {};

        for (let floor = 1; floor <= floors; floor++) {
            const isFirstFloor = floor === 1;
            const isTopFloor = floor === floors;
            const apartmentsCount = section.apartments?.[floor] || 0;
            const floorArea = section.floorAreas?.[floor] || 0;

            // Высота этажа
            const floorHeight = isFirstFloor
                ? (parseFloat(document.getElementById('firstFloorHeight')?.value) || 3.3)
                : (parseFloat(document.getElementById('floorHeight')?.value) || 2.8);

            // Расчёт теплопотерь
            const heatLoss = calculateFloorHeatLossPhysical({
                floorArea: floorArea,
                floorHeight: floorHeight,
                windowWidth: windowWidth,
                windowHeight: windowHeight,
                windowsCount: windowsCount,
                apartmentsCount: apartmentsCount,
                isFirstFloor: isFirstFloor,
                isTopFloor: isTopFloor,
                facadeLengthPerApt: 6
            });

            // Требуемая мощность на один прибор
            const requiredPowerKW = heatLoss.powerPerDeviceW / 1000;

            // Подбор радиатора
            const radiator = calculateRadiatorSize(requiredPowerKW, targetType, targetHeight, tempOptions);

            floorResults[floor] = {
                ...heatLoss,
                radiator: radiator,
                radiatorLabel: radiator.success ? radiator.label : `Мощность ${Math.ceil(heatLoss.powerPerDeviceW / 100) * 100} Вт`
            };

            // Добавляем радиаторы в общий список
            const devicesOnFloor = heatLoss.devicesCount || (apartmentsCount * windowsCount);
            for (let i = 0; i < devicesOnFloor; i++) {
                allRadiators.push({
                    section: s,
                    floor: floor,
                    ...radiator,
                    requiredPowerW: heatLoss.powerPerDeviceW,
                    windowType: heatLoss.windowType
                });
            }
        }

        sectionResults[s] = {
            floors: floorResults,
            totalDevices: Object.values(floorResults).reduce((sum, f) => sum + (f.devicesCount || 0), 0)
        };
    }

    // Группировка по типоразмеру
    const grouped = typeof groupRadiatorsBySize === 'function'
        ? groupRadiatorsBySize(allRadiators)
        : groupRadiatorsManual(allRadiators);

    // Подсчёт предупреждений
    const warnings = allRadiators.filter(r => r.needsSplit).length;

    // Суммарная мощность
    const totalActualPowerW = allRadiators
        .filter(r => r.success)
        .reduce((sum, r) => sum + (r.actualPowerW || 0), 0);

    return {
        sections: sectionResults,
        radiators: allRadiators,
        grouped: grouped,
        summary: {
            totalDevices: allRadiators.length,
            totalActualPowerW: totalActualPowerW,
            totalActualPowerKw: totalActualPowerW / 1000,
            uniqueSizes: grouped.length,
            warningsCount: warnings
        },
        params: {
            targetType,
            targetHeight,
            tempRegime: tempOptions
        }
    };
}

/**
 * Ручная группировка радиаторов (fallback)
 */
function groupRadiatorsManual(radiators) {
    const groups = {};
    for (const rad of radiators) {
        if (!rad.success) continue;
        const key = rad.label;
        if (!groups[key]) {
            groups[key] = { ...rad, count: 0, warnings: [] };
        }
        groups[key].count++;
        if (rad.warning) groups[key].warnings.push(rad.warning);
    }
    return Object.values(groups);
}

/**
 * Обновление отображения спецификации радиаторов
 * Показывает конкретные типоразмеры: "Радиатор стальной тип 22 500x1200"
 */
function updateRadiatorSpecificationDisplay() {
    const specContent = document.getElementById('powerSpecContent');
    if (!specContent) return;

    const result = calculateBuildingRadiatorsSpec();
    if (!result || result.radiators.length === 0) {
        specContent.innerHTML = '<p style="color: #86868b;">Заполните данные секций для расчёта спецификации</p>';
        return;
    }

    let html = '';

    // Параметры расчёта
    const { targetType, targetHeight, tempRegime } = result.params;
    const actualDeltaT = ((tempRegime.t_supply + tempRegime.t_return) / 2) - tempRegime.t_room;

    html += `<div style="margin-bottom: 16px; padding: 12px 14px; background: #f5f5f7; border-radius: 8px; border: 1px solid #e5e5e5;">
        <strong style="color: #1d1d1f;">Параметры подбора:</strong><br>
        <span style="color: #86868b;">Тип: ${targetType}, Высота: ${targetHeight}мм, Режим: ${tempRegime.t_supply}/${tempRegime.t_return}/${tempRegime.t_room}°C (ΔT=${actualDeltaT.toFixed(1)}K)</span>
    </div>`;

    // Таблица радиаторов по типоразмерам
    html += `<table style="width: 100%; border-collapse: collapse; margin-bottom: 16px;">
        <thead>
            <tr style="background: #1d1d1f; color: #fff;">
                <th style="padding: 10px 12px; text-align: left; font-weight: 500; font-size: 13px;">Наименование</th>
                <th style="padding: 10px 12px; text-align: center; font-weight: 500; font-size: 13px;">Мощность</th>
                <th style="padding: 10px 12px; text-align: center; font-weight: 500; font-size: 13px;">Кол-во</th>
            </tr>
        </thead>
        <tbody>`;

    result.grouped.forEach((group, index) => {
        const bgColor = index % 2 === 0 ? '#fafafa' : '#fff';
        const warningIcon = group.warnings?.length > 0 ? ' ⚠️' : '';
        html += `
            <tr style="background: ${bgColor};">
                <td style="padding: 10px 12px; border-bottom: 1px solid #e5e5e5; font-weight: 600; color: #1d1d1f; font-size: 13px;">
                    ${group.label}${warningIcon}
                </td>
                <td style="padding: 10px 12px; border-bottom: 1px solid #e5e5e5; text-align: center; color: #86868b; font-size: 13px;">
                    ${group.actualPowerW} Вт
                </td>
                <td style="padding: 10px 12px; border-bottom: 1px solid #e5e5e5; text-align: center; font-weight: 600; color: #1d1d1f; font-size: 13px;">
                    ${group.count} шт.
                </td>
            </tr>`;
    });

    html += `</tbody></table>`;

    // Итоги
    html += `<div style="padding: 14px 16px; background: #1d1d1f; color: #fff; border-radius: 10px; margin-bottom: 16px;">
        <strong style="font-size: 14px;">ИТОГО:</strong><br>
        <span style="color: #d1d1d6;">• Всего приборов: <strong style="color: #fff;">${result.summary.totalDevices} шт.</strong></span><br>
        <span style="color: #d1d1d6;">• Суммарная мощность: <strong style="color: #fff;">${result.summary.totalActualPowerKw.toFixed(2)} кВт</strong></span><br>
        <span style="color: #d1d1d6;">• Уникальных типоразмеров: ${result.summary.uniqueSizes}</span>
        ${result.summary.warningsCount > 0 ? `<br><span style="color: #ffcc00;">⚠️ Требуется разделение: ${result.summary.warningsCount} позиций</span>` : ''}
    </div>`;

    specContent.innerHTML = html;
}

/**
 * Экспорт спецификации радиаторов с типоразмерами
 * Формат: "Радиатор стальной тип [X] [Высота]x[Длина]"
 */
function exportRadiatorSpecification() {
    const result = calculateBuildingRadiatorsSpec();
    if (!result || result.radiators.length === 0) {
        alert('Нет данных для экспорта. Заполните данные секций.');
        return;
    }

    const { targetType, targetHeight, tempRegime } = result.params;
    const actualDeltaT = ((tempRegime.t_supply + tempRegime.t_return) / 2) - tempRegime.t_room;

    let text = '═══════════════════════════════════════════════════════════════\n';
    text += '       СПЕЦИФИКАЦИЯ РАДИАТОРОВ ОТОПЛЕНИЯ (Стадия «П»)\n';
    text += '═══════════════════════════════════════════════════════════════\n\n';

    text += '▌ ПАРАМЕТРЫ ПОДБОРА:\n';
    text += `  • Тип радиатора: ${targetType}\n`;
    text += `  • Высота радиатора: ${targetHeight} мм\n`;
    text += `  • Температурный режим: ${tempRegime.t_supply}/${tempRegime.t_return}/${tempRegime.t_room}°C\n`;
    text += `  • Температурный напор ΔT: ${actualDeltaT.toFixed(1)} K\n\n`;

    text += '───────────────────────────────────────────────────────────────\n';
    text += '▌ СПЕЦИФИКАЦИЯ РАДИАТОРОВ:\n';
    text += '───────────────────────────────────────────────────────────────\n\n';

    text += '  № │ Наименование                              │ Мощность │ Кол-во\n';
    text += '────┼───────────────────────────────────────────┼──────────┼────────\n';

    result.grouped.forEach((group, index) => {
        const num = String(index + 1).padStart(2);
        const name = group.label.padEnd(41);
        const power = `${group.actualPowerW} Вт`.padStart(8);
        const count = `${group.count} шт.`.padStart(6);
        const warn = group.warnings?.length > 0 ? ' ⚠' : '';
        text += `  ${num} │ ${name} │ ${power} │ ${count}${warn}\n`;
    });

    text += '\n───────────────────────────────────────────────────────────────\n';
    text += '▌ ИТОГО:\n';
    text += '───────────────────────────────────────────────────────────────\n';
    text += `  • Всего приборов: ${result.summary.totalDevices} шт.\n`;
    text += `  • Суммарная мощность: ${result.summary.totalActualPowerKw.toFixed(2)} кВт\n`;
    text += `  • Уникальных типоразмеров: ${result.summary.uniqueSizes}\n`;

    if (result.summary.warningsCount > 0) {
        text += `\n  ⚠ ВНИМАНИЕ: ${result.summary.warningsCount} позиций требуют разделения на 2 прибора\n`;
    }

    text += '\n═══════════════════════════════════════════════════════════════\n';

    // Скачиваем файл
    const blob = new Blob([text], { type: 'text/plain; charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Спецификация_радиаторов_${new Date().toISOString().slice(0,10)}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

/**
 * Создаёт HTML-блок для выбора типа и высоты радиатора — Apple Style
 */
function createRadiatorSelectorUI() {
    return `
    <div class="radiator-selector"
         style="background: #fafafa; border-radius: 12px; padding: 20px 24px; margin-bottom: 16px; border: 1px solid #e5e5e5;">
        <h3 style="color: #1d1d1f; margin-bottom: 16px; font-size: 15px; font-weight: 600;">
            Параметры подбора радиаторов
        </h3>
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 16px;">
            <div style="display: flex; align-items: center; gap: 10px;">
                <label style="color: #86868b; font-weight: 500; white-space: nowrap; font-size: 13px;">Тип:</label>
                <select id="radiatorType" onchange="updateRadiatorAndRecalc()"
                        style="padding: 8px 12px; border: 1px solid #e5e5e5; border-radius: 8px; font-size: 14px; font-family: inherit; background: #fff;">
                    <option value="10">Тип 10</option>
                    <option value="11">Тип 11</option>
                    <option value="21">Тип 21</option>
                    <option value="22" selected>Тип 22</option>
                    <option value="33">Тип 33</option>
                </select>
            </div>
            <div style="display: flex; align-items: center; gap: 10px;">
                <label style="color: #86868b; font-weight: 500; white-space: nowrap; font-size: 13px;">Высота:</label>
                <select id="radiatorHeight" onchange="updateRadiatorAndRecalc()"
                        style="padding: 8px 12px; border: 1px solid #e5e5e5; border-radius: 8px; font-size: 14px; font-family: inherit; background: #fff;">
                    <option value="300">300 мм</option>
                    <option value="500" selected>500 мм</option>
                    <option value="600">600 мм</option>
                    <option value="900">900 мм</option>
                </select>
            </div>
            <div style="display: flex; align-items: center; gap: 10px;">
                <label style="color: #86868b; font-weight: 500; white-space: nowrap; font-size: 13px;">t<sub>подачи</sub>:</label>
                <input type="number" id="t_supply" value="85" step="1" min="50" max="95"
                       oninput="updateRadiatorAndRecalc()"
                       style="width: 60px; padding: 8px 12px; border: 1px solid #e5e5e5; border-radius: 8px; font-size: 14px; font-family: inherit;">
                <span style="color: #86868b; font-size: 13px;">°C</span>
            </div>
            <div style="display: flex; align-items: center; gap: 10px;">
                <label style="color: #86868b; font-weight: 500; white-space: nowrap; font-size: 13px;">t<sub>обратки</sub>:</label>
                <input type="number" id="t_return" value="60" step="1" min="40" max="80"
                       oninput="updateRadiatorAndRecalc()"
                       style="width: 60px; padding: 8px 12px; border: 1px solid #e5e5e5; border-radius: 8px; font-size: 14px; font-family: inherit;">
                <span style="color: #86868b; font-size: 13px;">°C</span>
            </div>
        </div>
        <div style="margin-top: 12px; padding: 10px 14px; background: #fff; border-radius: 8px; font-size: 12px; color: #86868b; border: 1px solid #f0f0f0;">
            <strong style="color: #1d1d1f;">Формула:</strong> L = Q / (q × (ΔT/50)^1.3), где q — удельная теплоотдача (Вт/м)
        </div>
    </div>
    `;
}

/**
 * Обработчик изменения параметров радиатора
 */
function updateRadiatorAndRecalc() {
    // Обновляем глобальные параметры
    radiatorSelectionParams.targetType = parseInt(document.getElementById('radiatorType')?.value) || 22;
    radiatorSelectionParams.targetHeight = parseInt(document.getElementById('radiatorHeight')?.value) || 500;

    // Пересчитываем
    if (typeof autoCalculate === 'function') {
        autoCalculate();
    }

    // Обновляем спецификацию
    updateRadiatorSpecificationDisplay();
}

// Инициализация после загрузки DOM
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeHeatingCalcUI);
} else {
    // DOM уже загружен
    setTimeout(initializeHeatingCalcUI, 100);
}

// ========== ИНТЕГРАЦИЯ С ОСНОВНЫМ РАСЧЁТОМ ==========

/**
 * Хук для вызова после основного расчёта
 * Вызывайте эту функцию в конце calculateAll()
 */
function onCalculationComplete() {
    updatePowerSpecificationDisplay();
}

// Перехват оригинальной функции autoCalculate для добавления обновления спецификации
const originalAutoCalculateComplete = window.onCalculationComplete;
window.onCalculationComplete = function() {
    if (typeof originalAutoCalculateComplete === 'function') {
        originalAutoCalculateComplete();
    }
    // Используем новую функцию с подбором типоразмеров радиаторов
    updateRadiatorSpecificationDisplay();
};
