// Variables globales
let volcanoesData = [];
let earthquakesData = [];
let statisticsData = {};
let latestQuakeData = null; // <--- AGREGA ESTA LÍNEA
let map;

// Variables para los gráficos
let earthquakesByRegionChart;
let volcanoesByAlertChart;
let earthquakesByMonthChart;
let volcanoesByRegionChart;

// Colores para los gráficos
const chartColors = {
    primary: '#3498db',
    secondary: '#e74c3c',
    success: '#2ecc71',
    warning: '#e67e22',
    info: '#9b59b6',
    light: '#ecf0f1',
    dark: '#2c3e50'
};

// Cargar datos desde el archivo PHP
async function loadData() {
    try {
        showLoading(true);
        
        const response = await fetch('data.php');
        
        if (!response.ok) {
            throw new Error(`Error HTTP: ${response.status}`);
        }
        
        const data = await response.json();
        
        if (!data.success) {
            throw new Error(data.error || 'Error en los datos recibidos');
        }
        
        volcanoesData = data.volcanoes || [];
        earthquakesData = data.earthquakes || [];
        statisticsData = data.statistics || {};

        latestQuakeData = data.latest || null;

        // NUEVO: Manejar el último sismo
        if (data.latest) {
            updateLatestQuakeUI(data.latest);
        }
        
        updateStatistics();
        initMap();
        populateVolcanoesTable(volcanoesData);
        populateEarthquakesTable(earthquakesData);
        updateCharts(); // Esto llamará al nuevo gráfico comparativo
        updateTimestamps();
        showLoading(false);
    } catch (error) {
        console.error('Error cargando los datos:', error);
        showError('Error al cargar los datos: ' + error.message);
        showLoading(false);
        
        // Mostrar datos vacíos
        populateVolcanoesTable([]);
        populateEarthquakesTable([]);
        
        // Mostrar gráficos de ejemplo
        createSampleCharts();
    }
}

// Mostrar/ocultar loading
function showLoading(show) {
    let loadingElement = document.getElementById('loading');
    
    if (!loadingElement && show) {
        loadingElement = document.createElement('div');
        loadingElement.id = 'loading';
        loadingElement.innerHTML = `
            <div style="
                position: fixed;
                top: 0;
                left: 0;
                width: 100%;
                height: 100%;
                background: rgba(255,255,255,0.9);
                display: flex;
                justify-content: center;
                align-items: center;
                z-index: 9999;
            ">
                <div style="
                    background: white;
                    padding: 30px;
                    border-radius: 10px;
                    box-shadow: 0 4px 20px rgba(0,0,0,0.2);
                    text-align: center;
                    border-left: 4px solid #3498db;
                ">
                    <div style="font-size: 3rem; margin-bottom: 15px;">🌋</div>
                    <div style="font-size: 1.1rem; color: #2c3e50; margin-bottom: 10px;">Cargando datos del IGP</div>
                    <div style="color: #7f8c8d;">Por favor espere...</div>
                </div>
            </div>
        `;
        document.body.appendChild(loadingElement);
    }
    
    if (loadingElement) {
        loadingElement.style.display = show ? 'block' : 'none';
    }
}

function updateStatistics() {
    // 1. Conteos básicos
    const volcanoCount = statisticsData.total_volcanoes || volcanoesData.length;
    const earthquakeCount = statisticsData.total_earthquakes || earthquakesData.length;
    const orangeAlerts = volcanoesData.filter(v => v.alert === 'Naranja').length;

    // --- CÁLCULOS DE MAGNITUD (Min y Max) ---
    let minMag = 0;
    let maxMag = 0;

    if (earthquakesData.length > 0) {
        // Extraemos array solo con números de magnitud
        const magnitudes = earthquakesData.map(eq => parseFloat(eq.magnitud) || 0);
        
        // Calculamos con Math
        minMag = Math.min(...magnitudes);
        maxMag = Math.max(...magnitudes);
    }

    // --- ACTUALIZAR DOM ---

    // Tarjeta 1: Volcanes (Solo número, el texto ya está en HTML)
    document.querySelectorAll('.stat-value.volcanoes').forEach(el => {
        el.textContent = volcanoCount;
    });

    // Tarjeta 2: Sismos (Número + Rango Richter)
    const eqEl = document.querySelector('.stat-value.earthquakes');
    if (eqEl) eqEl.textContent = earthquakeCount;

    // Inyectar el texto del rango Richter
    const rangeEl = document.getElementById('quake-range-info');
    if (rangeEl) {
        rangeEl.innerHTML = `
            <div>Rango: <strong>${minMag.toFixed(1)} - ${maxMag.toFixed(1)}</strong></div>
            <div style="font-style: italic; color: #7f8c8d;">Escala de Richter</div>
        `;
    }

    // Tarjeta 3: Alerta Naranja (Solo número, el texto Sabancaya ya está en HTML)
    const activeEl = document.querySelector('.stat-value.active');
    if (activeEl) activeEl.textContent = orangeAlerts;

    // Tarjeta 4: Último Sismo (Lógica que ya teníamos)
    const magElement = document.getElementById('last-quake-mag');
    const detailsElement = document.getElementById('last-quake-details');

    if (magElement && detailsElement && latestQuakeData) {
        magElement.textContent = latestQuakeData.magnitud;
        detailsElement.innerHTML = `
            <div style="display:flex; justify-content:center; gap:10px; margin-bottom:4px;">
                <span>📅 ${latestQuakeData.fecha_local}</span>
                <span>⏰ ${latestQuakeData.hora_local}</span>
            </div>
            <div style="font-style: italic; color: #555;">
                "${latestQuakeData.referencia}"
            </div>
        `;
    }
}

// --- SEGURIDAD DE SESIÓN ---

// 1. Verificar si el usuario está logueado al cargar la página
document.addEventListener("DOMContentLoaded", async () => {
    try {
        const response = await fetch('auth.php', {
            method: 'POST',
            body: JSON.stringify({ action: 'check_session' })
        });
        const data = await response.json();

        if (!data.success) {
            // SI NO HAY SESIÓN, REDIRIGIR AL LOGIN
            window.location.href = 'login.html';
        } else {
            // Si hay sesión, mostrar nombre del usuario
            const userDisplay = document.getElementById('user-display');
            if(userDisplay) userDisplay.innerText = data.username;
        }
    } catch (error) {
        console.error("Error verificando sesión", error);
        window.location.href = 'login.html'; // Por seguridad, si falla, al login
    }
});

// 2. Función para Cerrar Sesión
async function logout() {
    try {
        await fetch('auth.php', {
            method: 'POST',
            body: JSON.stringify({ action: 'logout' })
        });
        // Redirigir al login inmediatamente
        window.location.href = 'login.html';
    } catch (error) {
        alert('Error al cerrar sesión');
    }
}

// Actualizar timestamps
function updateTimestamps() {
    const now = new Date().toLocaleTimeString('es-ES');
    document.querySelectorAll('.last-updated').forEach(el => {
        el.textContent = `Actualizado: ${now}`;
    });
}

// Mostrar mensaje de error
function showError(message) {
    const errorDiv = document.createElement('div');
    errorDiv.className = 'error-message';
    errorDiv.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        background: #e74c3c;
        color: white;
        padding: 15px 20px;
        border-radius: 5px;
        box-shadow: 0 4px 12px rgba(0,0,0,0.3);
        z-index: 1000;
        max-width: 400px;
        border-left: 4px solid #c0392b;
    `;
    errorDiv.innerHTML = `
        <strong>Error</strong>
        <div style="margin-top: 5px; font-size: 0.9em;">${message}</div>
    `;
    document.body.appendChild(errorDiv);
    
    setTimeout(() => {
        if (errorDiv.parentNode) {
            errorDiv.remove();
        }
    }, 8000);
}

// Inicializar el mapa
function initMap() {
    if (map) {
        map.remove();
    }
    
    map = L.map('map').setView([-12.0464, -77.0428], 5);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(map);

    // Añadir marcadores de volcanes
    volcanoesData.forEach(volcano => {
        let iconColor;
        if (volcano.alert === "Verde") {
            iconColor = 'green';
        } else if (volcano.alert === "Naranja") {
            iconColor = 'orange';
        } else {
            iconColor = 'red';
        }

        const volcanoIcon = L.divIcon({
            className: 'volcano-icon',
            html: `<div style="background-color: ${iconColor}; width: 20px; height: 20px; border-radius: 50%; border: 3px solid white; box-shadow: 0 0 5px rgba(0,0,0,0.5);"></div>`,
            iconSize: [20, 20],
            iconAnchor: [10, 10]
        });

        const marker = L.marker([volcano.lat, volcano.lng], { icon: volcanoIcon }).addTo(map);
        marker.bindPopup(`
            <div style="min-width: 200px;">
                <strong style="color: #2c3e50; font-size: 1.1em;">${volcano.name}</strong><br>
                <hr style="margin: 8px 0; border: none; border-top: 1px solid #eee;">
                <strong>Región:</strong> ${volcano.region}<br>
                <strong>Nivel de alerta:</strong> <span class="alert-level alert-${volcano.alert.toLowerCase()}">${volcano.alert}</span><br>
                <strong>Actividad:</strong> ${volcano.activity}
            </div>
        `);
    });

    // Añadir marcadores de sismos
    earthquakesData.forEach(earthquake => {
        const magnitude = earthquake.magnitud;
        let radius = magnitude * 2;
        let color = '#3498db';
        
        if (magnitude >= 5) {
            color = '#e74c3c';
        } else if (magnitude >= 4.5) {
            color = '#e67e22';
        }

        const circle = L.circle([earthquake.lat, earthquake.lng], {
            color: color,
            fillColor: color,
            fillOpacity: 0.3,
            radius: radius * 1000,
            weight: 2
        }).addTo(map);

        circle.bindPopup(`
            <div style="min-width: 200px;">
                <strong style="color: #2c3e50; font-size: 1.1em;">Sismo Registrado</strong><br>
                <hr style="margin: 8px 0; border: none; border-top: 1px solid #eee;">
                <strong>Fecha:</strong> ${formatDate(earthquake.date)}<br>
                <strong>Magnitud:</strong> <span class="magnitude">${earthquake.magnitud}</span><br>
                <strong>Profundidad:</strong> ${earthquake.depth} km<br>
                <strong>Región:</strong> ${earthquake.region}
            </div>
        `);
    });

    addLegend();
}

// Añadir leyenda al mapa
function addLegend() {
    const legend = L.control({ position: 'bottomright' });
    legend.onAdd = function (map) {
        const div = L.DomUtil.create('div', 'legend');
        div.innerHTML = `
            <h4 style="margin: 0 0 10px 0; color: #2c3e50;">Leyenda</h4>
            <div class="legend-item">
                <div class="legend-color" style="background-color: green;"></div>
                <span>Volcán en alerta verde</span>
            </div>
            <div class="legend-item">
                <div class="legend-color" style="background-color: orange;"></div>
                <span>Volcán en alerta naranja</span>
            </div>
            <div class="legend-item">
                <div class="legend-color" style="background-color: #3498db;"></div>
                <span>Sismo (magnitud < 4.5)</span>
            </div>
            <div class="legend-item">
                <div class="legend-color" style="background-color: #e67e22;"></div>
                <span>Sismo (magnitud 4.5-5.0)</span>
            </div>
            <div class="legend-item">
                <div class="legend-color" style="background-color: #e74c3c;"></div>
                <span>Sismo (magnitud > 5.0)</span>
            </div>
        `;
        return div;
    };
    legend.addTo(map);
}

// Actualizar gráficos con datos reales
function updateCharts() {
    // Destruir gráficos existentes
    destroyCharts();
    
    // Crear gráficos con datos reales
    createEarthquakesByRegionChart();
    createVolcanoesByAlertChart();
    createEarthquakesByMonthChart();
    createVolcanoesByRegionChart();
}

// Destruir gráficos existentes
function destroyCharts() {
    if (earthquakesByRegionChart) {
        earthquakesByRegionChart.destroy();
    }
    if (volcanoesByAlertChart) {
        volcanoesByAlertChart.destroy();
    }
    if (earthquakesByMonthChart) {
        earthquakesByMonthChart.destroy();
    }
    if (volcanoesByRegionChart) {
        volcanoesByRegionChart.destroy();
    }
}

// Gráfico 1: Sismos por Región
function createEarthquakesByRegionChart() {
    const ctx = document.getElementById('earthquakesByRegionChart').getContext('2d');
    
    // Procesar datos
    const regionCounts = {};
    earthquakesData.forEach(earthquake => {
        const region = earthquake.region || 'Desconocido';
        regionCounts[region] = (regionCounts[region] || 0) + 1;
    });
    
    const regions = Object.keys(regionCounts);
    const counts = Object.values(regionCounts);
    
    earthquakesByRegionChart = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: regions,
            datasets: [{
                label: 'Cantidad de Sismos',
                data: counts,
                backgroundColor: regions.map((_, i) => 
                    ['#3498db', '#e74c3c', '#2ecc71', '#e67e22', '#9b59b6', '#1abc9c'][i % 6]
                ),
                borderColor: regions.map((_, i) => 
                    ['#2980b9', '#c0392b', '#27ae60', '#d35400', '#8e44ad', '#16a085'][i % 6]
                ),
                borderWidth: 1
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    display: false
                },
                title: {
                    display: true,
                    text: 'Distribución de Sismos por Región'
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    title: {
                        display: true,
                        text: 'Cantidad de Sismos'
                    }
                },
                x: {
                    title: {
                        display: true,
                        text: 'Regiones'
                    }
                }
            }
        }
    });
}

// Gráfico 2: Volcanes por Nivel de Alerta
function createVolcanoesByAlertChart() {
    const ctx = document.getElementById('volcanoesByAlertChart').getContext('2d');
    
    // Procesar datos
    const alertCounts = {};
    volcanoesData.forEach(volcano => {
        const alert = volcano.alert || 'Verde';
        alertCounts[alert] = (alertCounts[alert] || 0) + 1;
    });
    
    const alerts = Object.keys(alertCounts);
    const counts = Object.values(alertCounts);
    
    // Colores según el nivel de alerta
    const backgroundColors = alerts.map(alert => {
        switch(alert) {
            case 'Naranja': return '#e67e22';
            case 'Verde': return '#2ecc71';
            case 'Rojo': return '#e74c3c';
            default: return '#95a5a6';
        }
    });
    
    volcanoesByAlertChart = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: alerts.map(alert => `${alert} (${alertCounts[alert]})`),
            datasets: [{
                data: counts,
                backgroundColor: backgroundColors,
                borderColor: backgroundColors.map(color => color.replace('0.8', '1')),
                borderWidth: 2
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'bottom',
                    labels: {
                        padding: 20,
                        usePointStyle: true
                    }
                },
                title: {
                    display: true,
                    text: 'Distribución de Volcanes por Nivel de Alerta'
                }
            },
            cutout: '50%'
        }
    });
}

// Gráfico 3: Sismos por Mes
// Gráfico Comparativo: Sismos por Mes (2022 vs 2023 vs 2024)
function createEarthquakesByMonthChart() {
    const ctx = document.getElementById('earthquakesByMonthChart').getContext('2d');
    
    // Arrays para guardar conteo por mes (0-11)
    const counts2022 = new Array(12).fill(0);
    const counts2023 = new Array(12).fill(0);
    const counts2024 = new Array(12).fill(0);
    
    earthquakesData.forEach(eq => {
        // Obtenemos el año. Si 'year' viene en el JSON, úsalo. Si no, sácalo de la fecha.
        let year = eq.year;
        let month = -1;

        if (eq.date || eq.fecha_utc) {
            // Maneja fecha string "YYYY-MM-DD" que viene de MySQL
            const dateStr = eq.date || eq.fecha_utc;
            const dateObj = new Date(dateStr);
            if (!isNaN(dateObj)) {
                month = dateObj.getMonth(); // Enero = 0
                if (!year) year = dateObj.getFullYear();
            }
        }

        // Incrementamos el contador correspondiente
        if (month >= 0) {
            if (year === 2022) counts2022[month]++;
            if (year === 2023) counts2023[month]++;
            if (year === 2024) counts2024[month]++;
        }
    });

    const months = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

    earthquakesByMonthChart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: months,
            datasets: [
                {
                    label: '2024',
                    data: counts2024,
                    borderColor: '#e74c3c', // Rojo vivo
                    backgroundColor: 'rgba(231, 76, 60, 0.1)',
                    borderWidth: 3,
                    tension: 0.3,
                    fill: true
                },
                {
                    label: '2023',
                    data: counts2023,
                    borderColor: '#3498db', // Azul
                    backgroundColor: 'transparent',
                    borderWidth: 2,
                    borderDash: [5, 5], // Línea punteada
                    tension: 0.3
                },
                {
                    label: '2022',
                    data: counts2022,
                    borderColor: '#95a5a6', // Gris
                    backgroundColor: 'transparent',
                    borderWidth: 2,
                    tension: 0.3
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                title: {
                    display: true,
                    text: 'Comparativa Anual de Sismicidad'
                },
                tooltip: {
                    mode: 'index',
                    intersect: false
                }
            },
            interaction: {
                mode: 'nearest',
                axis: 'x',
                intersect: false
            },
            scales: {
                y: {
                    beginAtZero: true,
                    title: { display: true, text: 'Cantidad de Sismos' }
                }
            }
        }
    });
}

// Gráfico 4: Volcanes por Región
function createVolcanoesByRegionChart() {
    const ctx = document.getElementById('volcanoesByRegionChart').getContext('2d');
    
    // Procesar datos
    const regionCounts = {};
    volcanoesData.forEach(volcano => {
        const region = volcano.region || 'Desconocido';
        regionCounts[region] = (regionCounts[region] || 0) + 1;
    });
    
    const regions = Object.keys(regionCounts);
    const counts = Object.values(regionCounts);
    
    volcanoesByRegionChart = new Chart(ctx, {
        type: 'polarArea',
        data: {
            labels: regions,
            datasets: [{
                data: counts,
                backgroundColor: [
                    '#e74c3c', '#3498db', '#2ecc71', '#e67e22', 
                    '#9b59b6', '#1abc9c', '#f1c40f', '#34495e'
                ].slice(0, regions.length),
                borderWidth: 2,
                borderColor: '#ffffff'
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'right',
                    labels: {
                        padding: 15,
                        usePointStyle: true
                    }
                },
                title: {
                    display: true,
                    text: 'Distribución de Volcanes por Región'
                }
            },
            scales: {
                r: {
                    pointLabels: {
                        display: false
                    }
                }
            }
        }
    });
}

// Crear gráficos de ejemplo (para cuando hay error)
function createSampleCharts() {
    destroyCharts();
    
    const sampleData = {
        regions: ['Arequipa', 'Tacna', 'Moquegua', 'Ayacucho', 'Cusco'],
        alerts: ['Verde', 'Naranja'],
        months: ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun'],
        counts: [5, 8, 12, 7, 9, 15]
    };
    
    // Gráfico 1 de ejemplo
    const ctx1 = document.getElementById('earthquakesByRegionChart').getContext('2d');
    earthquakesByRegionChart = new Chart(ctx1, {
        type: 'bar',
        data: {
            labels: sampleData.regions,
            datasets: [{
                label: 'Sismos (Ejemplo)',
                data: [8, 12, 5, 7, 9],
                backgroundColor: '#3498db'
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                title: {
                    display: true,
                    text: 'Datos de Ejemplo - Error en conexión'
                }
            }
        }
    });
    
    // Gráfico 2 de ejemplo
    const ctx2 = document.getElementById('volcanoesByAlertChart').getContext('2d');
    volcanoesByAlertChart = new Chart(ctx2, {
        type: 'doughnut',
        data: {
            labels: ['Verde (14)', 'Naranja (2)'],
            datasets: [{
                data: [14, 2],
                backgroundColor: ['#2ecc71', '#e67e22']
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false
        }
    });
    
    // Gráfico 3 de ejemplo
    const ctx3 = document.getElementById('earthquakesByMonthChart').getContext('2d');
    earthquakesByMonthChart = new Chart(ctx3, {
        type: 'line',
        data: {
            labels: sampleData.months,
            datasets: [{
                label: 'Sismos (Ejemplo)',
                data: sampleData.counts,
                borderColor: '#3498db',
                tension: 0.4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false
        }
    });
    
    // Gráfico 4 de ejemplo
    const ctx4 = document.getElementById('volcanoesByRegionChart').getContext('2d');
    volcanoesByRegionChart = new Chart(ctx4, {
        type: 'polarArea',
        data: {
            labels: sampleData.regions,
            datasets: [{
                data: [6, 4, 3, 2, 1],
                backgroundColor: ['#e74c3c', '#3498db', '#2ecc71', '#e67e22', '#9b59b6']
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false
        }
    });
}

// Formatear fecha
function formatDate(dateString) {
    if (!dateString) return 'N/A';
    
    try {
        const date = new Date(dateString);
        return date.toLocaleDateString('es-ES', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric'
        });
    } catch (e) {
        return dateString;
    }
}

// Llenar tabla de volcanes
function populateVolcanoesTable(data) {
    const tableBody = document.querySelector('#volcanoes-table tbody');
    if (!tableBody) return;
    
    tableBody.innerHTML = '';
    
    if (data.length === 0) {
        const row = document.createElement('tr');
        row.innerHTML = `<td colspan="4" class="no-data">No se encontraron volcanes en la base de datos</td>`;
        tableBody.appendChild(row);
        return;
    }
    
    data.forEach(volcano => {
        const row = document.createElement('tr');
        row.innerHTML = `
            <td><strong>${volcano.name || 'N/A'}</strong></td>
            <td>${volcano.region || 'N/A'}</td>
            <td><span class="alert-level alert-${(volcano.alert || 'Verde').toLowerCase()}">${volcano.alert || 'Verde'}</span></td>
            <td>${volcano.activity || 'Por determinar'}</td>
        `;
        tableBody.appendChild(row);
    });
}

// Llenar tabla de sismos
function populateEarthquakesTable(data) {
    const tableBody = document.querySelector('#earthquakes-table tbody');
    if (!tableBody) return;
    
    tableBody.innerHTML = '';
    
    if (data.length === 0) {
        const row = document.createElement('tr');
        row.innerHTML = `<td colspan="4" class="no-data">No se encontraron sismos en la base de datos</td>`;
        tableBody.appendChild(row);
        return;
    }
    
    data.forEach(earthquake => {
        const row = document.createElement('tr');
        row.innerHTML = `
            <td>${formatDate(earthquake.date)}</td>
            <td><span class="magnitude">${earthquake.magnitud || 'N/A'}</span></td>
            <td>${earthquake.depth || 'N/A'}</td>
            <td>${earthquake.region || 'N/A'}</td>
        `;
        tableBody.appendChild(row);
    });
}

// Filtrar volcanes
function setupVolcanoFilters() {
    const regionFilter = document.getElementById('region-filter');
    const alertFilter = document.getElementById('alert-filter');
    
    if (regionFilter) {
        regionFilter.addEventListener('change', filterVolcanoes);
    }
    if (alertFilter) {
        alertFilter.addEventListener('change', filterVolcanoes);
    }
}

function filterVolcanoes() {
    const region = document.getElementById('region-filter')?.value || 'all';
    const alert = document.getElementById('alert-filter')?.value || 'all';
    
    let filteredData = volcanoesData;
    
    if (region !== 'all') {
        filteredData = filteredData.filter(volcano => volcano.region === region);
    }
    
    if (alert !== 'all') {
        filteredData = filteredData.filter(volcano => volcano.alert === alert);
    }
    
    populateVolcanoesTable(filteredData);
}

// Filtrar sismos
function setupEarthquakeFilters() {
    const yearFilter = document.getElementById('year-filter');
    const magnitudeFilter = document.getElementById('magnitude-filter');
    
    if (yearFilter) {
        yearFilter.addEventListener('change', filterEarthquakes);
    }
    if (magnitudeFilter) {
        magnitudeFilter.addEventListener('change', filterEarthquakes);
    }
}

// Función para renderizar la tarjeta del último sismo
function updateLatestQuakeUI(quake) {
    const card = document.getElementById('latest-quake-card');
    const container = document.getElementById('latest-quake-container');
    
    if (!quake || !container) return;

    // Mostrar la tarjeta (estaba oculta por defecto)
    card.style.display = 'block';

    container.innerHTML = `
        <div class="latest-quake-grid">
            <div class="quake-stat">
                <div class="quake-stat-label">Fecha Local</div>
                <div class="quake-stat-value">${quake.fecha_local || 'N/A'}</div>
                <div style="font-size: 0.9rem;">${quake.hora_local || ''}</div>
            </div>
            
            <div class="quake-stat" style="background: #fff3f3;">
                <div class="quake-stat-label">Magnitud</div>
                <div class="quake-magnitude-big">${quake.magnitud}</div>
            </div>
            
            <div class="quake-stat">
                <div class="quake-stat-label">Profundidad</div>
                <div class="quake-stat-value">${quake.profundidad} km</div>
            </div>
            
            <div class="quake-stat">
                <div class="quake-stat-label">Intensidad</div>
                <div class="quake-stat-value" style="font-size: 0.9rem;">${quake.intensidad || '-'}</div>
            </div>

            <div class="quake-details-text">
                <div>
                    <strong>Referencia:</strong> ${quake.referencia}
                </div>
                <div style="background: #eee; padding: 5px 10px; border-radius: 4px;">
                    <i class="fas fa-map-marker-alt"></i> ${quake.epicentro}
                </div>
            </div>
        </div>
    `;
}

function filterEarthquakes() {
    const year = document.getElementById('year-filter')?.value || 'all';
    const magnitude = document.getElementById('magnitude-filter')?.value || 'all';
    
    let filteredData = earthquakesData;
    
    if (year !== 'all') {
        filteredData = filteredData.filter(earthquake => {
            const earthquakeYear = new Date(earthquake.date).getFullYear();
            return earthquakeYear.toString() === year;
        });
    }
    
    if (magnitude !== 'all') {
        if (magnitude === '4-4.5') {
            filteredData = filteredData.filter(earthquake => earthquake.magnitud >= 4 && earthquake.magnitud <= 4.5);
        } else if (magnitude === '4.6-5') {
            filteredData = filteredData.filter(earthquake => earthquake.magnitud >= 4.6 && earthquake.magnitud <= 5);
        } else if (magnitude === '5.1+') {
            filteredData = filteredData.filter(earthquake => earthquake.magnitud >= 5.1);
        }
    }
    
    populateEarthquakesTable(filteredData);
}

// Establecer fecha actual
function setCurrentDate() {
    const dateElement = document.getElementById('current-date');
    if (dateElement) {
        dateElement.textContent = new Date().toLocaleDateString('es-ES', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    }
}

// Inicializar la aplicación
function initApp() {
    setCurrentDate();
    setupVolcanoFilters();
    setupEarthquakeFilters();
    loadData();
    
    // Actualizar cada 5 minutos
    setInterval(() => {
        loadData();
        setCurrentDate();
    }, 5 * 60 * 1000);
}

// Inicializar cuando el DOM esté listo
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
} else {
    initApp();
}