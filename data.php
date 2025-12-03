<?php
// data.php - API para servir datos del dashboard

// Headers para API
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] == 'OPTIONS') {
    exit(0);
}

require_once __DIR__ . '/config.php';

function sendResponse($data, $statusCode = 200) {
    http_response_code($statusCode);
    echo json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_NUMERIC_CHECK);
    exit;
}

function sendError($message, $statusCode = 500) {
    sendResponse([
        'success' => false,
        'error' => $message,
        'timestamp' => date('Y-m-d H:i:s')
    ], $statusCode);
}

// 1. Obtener Volcanes
function getVolcanoesData($pdo) {
    try {
        $stmt = $pdo->query("
            SELECT 
                volcan as name,
                region,
                nivel as alert,
                alerta as activity,
                latitude as lat,
                longitude as lng,
                resena
            FROM volcanoes 
            ORDER BY 
                CASE 
                    WHEN nivel = 'Naranja' THEN 1
                    WHEN nivel = 'Verde' THEN 2
                    ELSE 3
                END, region, volcan
        ");
        return $stmt->fetchAll();
    } catch (PDOException $e) {
        return [];
    }
}

// 2. Obtener Sismos (Incluyendo el año para el gráfico)
function getEarthquakesData($pdo, $limit = 500) {
    try {
        // Seleccionamos 'year' explícitamente para el gráfico comparativo
        $stmt = $pdo->prepare("
            SELECT 
                fecha_utc as date,
                magnitud,
                profundidad as depth,
                epicentro as region,
                latitude as lat,
                longitude as lng,
                year, 
                hora_utc
            FROM earthquakes 
            ORDER BY fecha_utc DESC, hora_utc DESC 
            LIMIT :limit
        ");
        
        $stmt->bindValue(':limit', $limit, PDO::PARAM_INT);
        $stmt->execute();
        
        return $stmt->fetchAll();
    } catch (PDOException $e) {
        return [];
    }
}

// 3. NUEVA FUNCIÓN: Obtener el Último Sismo Destacado
function getUltimoSismo($pdo) {
    try {
        // Obtenemos el único registro de la tabla ultimo_sismo
        $stmt = $pdo->query("SELECT * FROM ultimo_sismo LIMIT 1");
        $data = $stmt->fetch();
        return $data ? $data : null;
    } catch (PDOException $e) {
        return null;
    }
}

// 4. Estadísticas Generales
function getStatistics($pdo) {
    try {
        $stats = [];
        
        // Conteos básicos
        $stats['total_volcanoes'] = $pdo->query("SELECT COUNT(*) FROM volcanoes")->fetchColumn();
        $stats['total_earthquakes'] = $pdo->query("SELECT COUNT(*) FROM earthquakes")->fetchColumn();
        
        return $stats;
    } catch (PDOException $e) {
        return [];
    }
}

// --- LÓGICA PRINCIPAL ---
try {
    $action = $_GET['action'] ?? 'all';
    $limit = isset($_GET['limit']) ? intval($_GET['limit']) : 1000; // Aumentamos límite para ver historial
    
    $pdo = getDBConnection();
    
    if (!$pdo) {
        sendError('Error de conexión a BD');
    }
    
    switch ($action) {
        case 'volcanoes':
            $data = ['success' => true, 'volcanoes' => getVolcanoesData($pdo)];
            break;
            
        case 'earthquakes':
            $data = ['success' => true, 'earthquakes' => getEarthquakesData($pdo, $limit)];
            break;
            
        case 'latest':
            $data = ['success' => true, 'data' => getUltimoSismo($pdo)];
            break;
            
        case 'all':
        default:
            // Aquí es donde sucede la magia: Enviamos TODO junto
            $data = [
                'success' => true,
                'volcanoes' => getVolcanoesData($pdo),
                'earthquakes' => getEarthquakesData($pdo, $limit),
                'latest' => getUltimoSismo($pdo), // ¡Importante! Enviamos el último sismo aquí
                'statistics' => getStatistics($pdo),
                'timestamp' => date('Y-m-d H:i:s')
            ];
            break;
    }
    
    sendResponse($data);
    
} catch (Exception $e) {
    sendError($e->getMessage());
}
?>