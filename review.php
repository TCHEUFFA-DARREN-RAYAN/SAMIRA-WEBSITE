<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

// Handle preflight requests
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

// File path - stored in same directory as this PHP file
$reviewsFile = __DIR__ . '/reviews.json';

// Initialize reviews file if it doesn't exist
if (!file_exists($reviewsFile)) {
    file_put_contents($reviewsFile, json_encode([]));
    chmod($reviewsFile, 0644);
}

// Load reviews from JSON file
function loadReviews($file) {
    if (!file_exists($file)) {
        return [];
    }
    
    $data = file_get_contents($file);
    if ($data === false || $data === '') {
        return [];
    }
    
    $reviews = json_decode($data, true);
    return is_array($reviews) ? $reviews : [];
}

// Save reviews to JSON file
function saveReviews($file, $reviews) {
    $data = json_encode($reviews, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
    
    if ($data === false) {
        throw new Exception('Failed to encode JSON');
    }
    
    $result = file_put_contents($file, $data, LOCK_EX);
    
    if ($result === false) {
        throw new Exception('Failed to save reviews');
    }
    
    return true;
}

// Validate review data
function validateReview($review) {
    $errors = [];
    
    if (empty($review['name']) || trim($review['name']) === '') {
        $errors[] = 'Name is required';
    } elseif (strlen($review['name']) > 100) {
        $errors[] = 'Name must be less than 100 characters';
    }
    
    if (empty($review['review']) || trim($review['review']) === '') {
        $errors[] = 'Review text is required';
    } elseif (strlen($review['review']) > 1000) {
        $errors[] = 'Review must be less than 1000 characters';
    }
    
    if (!isset($review['rating']) || !is_numeric($review['rating'])) {
        $errors[] = 'Rating is required';
    } elseif ($review['rating'] < 1 || $review['rating'] > 5) {
        $errors[] = 'Rating must be between 1 and 5';
    }
    
    return $errors;
}

// Sanitize input to prevent XSS
function sanitizeInput($str) {
    return htmlspecialchars(trim($str), ENT_QUOTES, 'UTF-8');
}

// Main logic
try {
    $method = $_SERVER['REQUEST_METHOD'];
    
    if ($method === 'GET') {
        // Return all reviews
        $reviews = loadReviews($reviewsFile);
        
        // Filter only approved reviews
        $approvedReviews = array_filter($reviews, function($review) {
            return !isset($review['approved']) || $review['approved'] === true;
        });
        
        // Sort by date (newest first)
        usort($approvedReviews, function($a, $b) {
            $dateA = isset($a['date']) ? strtotime($a['date']) : 0;
            $dateB = isset($b['date']) ? strtotime($b['date']) : 0;
            return $dateB - $dateA;
        });
        
        echo json_encode(array_values($approvedReviews));
        
    } elseif ($method === 'POST') {
        // Add new review
        $rawInput = file_get_contents('php://input');
        
        if (empty($rawInput)) {
            http_response_code(400);
            echo json_encode(['error' => 'No data received']);
            exit();
        }
        
        $input = json_decode($rawInput, true);
        
        if ($input === null) {
            http_response_code(400);
            echo json_encode(['error' => 'Invalid JSON data']);
            exit();
        }
        
        // Validate input
        $errors = validateReview($input);
        if (!empty($errors)) {
            http_response_code(400);
            echo json_encode(['error' => 'Validation failed', 'errors' => $errors]);
            exit();
        }
        
        // Create new review
        $newReview = [
            'id' => (string)(time() . rand(100, 999)),
            'name' => sanitizeInput($input['name']),
            'review' => sanitizeInput($input['review']),
            'rating' => (int)$input['rating'],
            'date' => date('c'),
            'approved' => true
        ];
        
        // Load existing reviews
        $reviews = loadReviews($reviewsFile);
        
        // Add new review to the beginning
        array_unshift($reviews, $newReview);
        
        // Save to file
        saveReviews($reviewsFile, $reviews);
        
        http_response_code(201);
        echo json_encode([
            'success' => true,
            'message' => 'Review submitted successfully',
            'review' => $newReview
        ]);
        
    } else {
        http_response_code(405);
        echo json_encode(['error' => 'Method not allowed']);
    }
    
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['error' => 'Server error', 'message' => $e->getMessage()]);
}
?>