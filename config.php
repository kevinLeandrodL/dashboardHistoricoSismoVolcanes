<?php
// config.php - Configuración de la base de datos

// Configuración de la base de datos para XAMPP
define('DB_HOST', 'localhost');
define('DB_USER', 'root');
define('DB_PASS', '');  // Contraseña vacía por defecto en XAMPP
define('DB_NAME', 'volcano_monitoring');
define('DB_CHARSET', 'utf8mb4');

// Función para conexión a la base de datos
function getDBConnection() {
    try {
        $dsn = "mysql:host=" . DB_HOST . ";dbname=" . DB_NAME . ";charset=" . DB_CHARSET;
        $pdo = new PDO($dsn, DB_USER, DB_PASS);
        
        // Configurar atributos de PDO
        $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
        $pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
        $pdo->setAttribute(PDO::ATTR_EMULATE_PREPARES, false);
        
        return $pdo;
    } catch (PDOException $e) {
        // Log del error
        error_log("Error de conexión a la base de datos: " . $e->getMessage());
        return null;
    }
}

// Función para verificar la conexión
function verifyDatabase() {
    $pdo = getDBConnection();
    
    if (!$pdo) {
        return ['success' => false, 'message' => 'No se pudo conectar a la base de datos'];
    }
    
    try {
        // Verificar si existen las tablas
        $tables = ['volcanoes', 'earthquakes'];
        $missingTables = [];
        
        foreach ($tables as $table) {
            $stmt = $pdo->query("SHOW TABLES LIKE '$table'");
            if ($stmt->rowCount() === 0) {
                $missingTables[] = $table;
            }
        }
        
        if (!empty($missingTables)) {
            return [
                'success' => false, 
                'message' => 'Faltan las siguientes tablas: ' . implode(', ', $missingTables)
            ];
        }
        
        // Verificar conteo de registros
        $volcanoCount = $pdo->query("SELECT COUNT(*) as count FROM volcanoes")->fetch()['count'];
        $earthquakeCount = $pdo->query("SELECT COUNT(*) as count FROM earthquakes")->fetch()['count'];
        
        return [
            'success' => true,
            'message' => 'Conexión exitosa',
            'data' => [
                'volcanoes' => $volcanoCount,
                'earthquakes' => $earthquakeCount
            ]
        ];
        
    } catch (PDOException $e) {
        return ['success' => false, 'message' => 'Error al verificar la base de datos: ' . $e->getMessage()];
    }
}
?>