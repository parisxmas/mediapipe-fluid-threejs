import * as THREE from 'three';
import { Hands, HAND_CONNECTIONS } from '@mediapipe/hands';
import { Camera } from '@mediapipe/camera_utils';

// --- Configuration ---
const VIDEO_WIDTH = 1280;
const VIDEO_HEIGHT = 720;
const CUBE_SIZE = 0.8;
const PARTICLE_COUNT = 200;
const PARTICLE_RADIUS = 0.025;
const GRAVITY = -0.003;
const BOUNCE_DAMPING = 0.7;
const COHESION_STRENGTH = 0.00005; // Much weaker cohesion
const VISCOSITY = 0.02; // Less viscosity for more individual movement
const INTERACTION_RADIUS = 0.06;
const TURBULENCE = 0.002; // Random motion added each frame

// --- Globals ---
let scene, camera, renderer;
let handMesh; // Container for hand 3D objects
let videoElement;
let hands; // MediaPipe Hands instance
let cubeMesh;
let handPositions = []; // Store all landmark positions for rotation calculation
let handPositionsLocal = []; // Hand positions in cube local space
const HAND_PUSH_RADIUS = 0.12; // How close hand needs to be to push particles
const HAND_PUSH_FORCE = 0.015; // How hard hand pushes particles

// Particle system
let particles = [];
let particlesMesh;

// --- Initialization ---
async function init() {
    // 1. Setup Three.js Scene
    setupThreeJS();

    // 2. Setup MediaPipe
    await setupMediaPipe();

    // 3. Start Animation Loop
    animate();
}

function setupThreeJS() {
    const container = document.getElementById('canvas-container');

    // Scene - transparent for AR overlay
    scene = new THREE.Scene();
    // No background - let video show through

    // Camera
    camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 1000);
    camera.position.set(0, 0, 3);
    camera.lookAt(0, 0, 0);

    // Renderer - transparent background
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setClearColor(0x000000, 0); // Transparent
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(window.devicePixelRatio);
    container.appendChild(renderer.domElement);

    // Lights
    const ambientLight = new THREE.AmbientLight(0xffffff, 1.5);
    scene.add(ambientLight);

    const directionalLight = new THREE.DirectionalLight(0xffffff, 1);
    directionalLight.position.set(5, 10, 7);
    scene.add(directionalLight);

    const pointLight = new THREE.PointLight(0x00ffff, 1, 100);
    pointLight.position.set(0, 2, 2);
    scene.add(pointLight);

    // Hand Container
    handMesh = new THREE.Group();
    scene.add(handMesh);

    // Initialize Hand Visuals (Spheres for joints, Cylinders for bones)
    initHandVisuals();

    // Create Transparent Cube
    createCube();

    // Resize Handler
    window.addEventListener('resize', onWindowResize, false);
}

// Store references to meshes for updating
const jointMeshes = [];
const boneMeshes = [];

function initHandVisuals() {
    // Materials
    const jointMaterial = new THREE.MeshStandardMaterial({
        color: 0x00ffff,
        emissive: 0x0088aa,
        roughness: 0.3,
        metalness: 0.8
    });

    const boneMaterial = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.6,
        roughness: 0.5
    });

    // Create 21 joints
    for (let i = 0; i < 21; i++) {
        const geometry = new THREE.SphereGeometry(0.04, 16, 16);
        const mesh = new THREE.Mesh(geometry, jointMaterial);
        handMesh.add(mesh);
        jointMeshes.push(mesh);
    }

    // Create bones (connections)
    // HAND_CONNECTIONS is an array of [start, end] indices
    // We need to define our own connections or use the ones from MediaPipe if available in a way we can iterate
    // MediaPipe's HAND_CONNECTIONS is usually available. Let's assume standard hand topology.
    // 21 landmarks, so roughly 20-21 bones depending on how we draw.
    // We will create a pool of cylinders and position them dynamically.
    for (let i = 0; i < 21; i++) { // Enough for all connections
        const geometry = new THREE.CylinderGeometry(0.02, 0.02, 1, 8);
        const mesh = new THREE.Mesh(geometry, boneMaterial);
        mesh.visible = false; // Hide initially
        handMesh.add(mesh);
        boneMeshes.push(mesh);
    }
}

function createCube() {
    // Create a transparent cube with glowing edges
    const cubeGeometry = new THREE.BoxGeometry(CUBE_SIZE, CUBE_SIZE, CUBE_SIZE);

    // Transparent material with edge glow effect
    const cubeMaterial = new THREE.MeshBasicMaterial({
        color: 0x00ffff,
        transparent: true,
        opacity: 0.08,
        side: THREE.DoubleSide,
        depthWrite: false
    });

    cubeMesh = new THREE.Mesh(cubeGeometry, cubeMaterial);
    cubeMesh.position.set(0, 0, 0);
    cubeMesh.renderOrder = 1;

    // Add wireframe edges for better visibility - using LineSegments that render on both sides
    const edgesGeometry = new THREE.EdgesGeometry(cubeGeometry);
    const edgesMaterial = new THREE.LineBasicMaterial({
        color: 0x00ffff,
        transparent: true,
        opacity: 1.0,
        depthTest: false  // Always render edges
    });
    const edges = new THREE.LineSegments(edgesGeometry, edgesMaterial);
    edges.renderOrder = 2;
    cubeMesh.add(edges);

    scene.add(cubeMesh);

    // Create particles inside the cube
    createParticles();
}

function createParticles() {
    const halfSize = CUBE_SIZE / 2 - 0.05; // Slightly inside the cube

    // Create particle geometry
    const particleGeometry = new THREE.BufferGeometry();
    const positions = new Float32Array(PARTICLE_COUNT * 3);
    const colors = new Float32Array(PARTICLE_COUNT * 3);

    for (let i = 0; i < PARTICLE_COUNT; i++) {
        // Random position inside cube
        const x = (Math.random() - 0.5) * CUBE_SIZE * 0.8;
        const y = (Math.random() - 0.5) * CUBE_SIZE * 0.8;
        const z = (Math.random() - 0.5) * CUBE_SIZE * 0.8;

        positions[i * 3] = x;
        positions[i * 3 + 1] = y;
        positions[i * 3 + 2] = z;

        // Random color (cyan to magenta gradient)
        colors[i * 3] = Math.random() * 0.5 + 0.5; // R
        colors[i * 3 + 1] = Math.random() * 0.5; // G
        colors[i * 3 + 2] = Math.random() * 0.5 + 0.5; // B

        // Store particle data with velocity
        particles.push({
            position: new THREE.Vector3(x, y, z),
            velocity: new THREE.Vector3(
                (Math.random() - 0.5) * 0.02,
                (Math.random() - 0.5) * 0.02,
                (Math.random() - 0.5) * 0.02
            )
        });
    }

    particleGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    particleGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const particleMaterial = new THREE.PointsMaterial({
        size: 0.05,
        vertexColors: true,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        sizeAttenuation: true
    });

    particlesMesh = new THREE.Points(particleGeometry, particleMaterial);
    particlesMesh.renderOrder = 3;
    cubeMesh.add(particlesMesh); // Add to cube so they rotate together
}

function updateParticles() {
    if (!particlesMesh || particles.length === 0 || !cubeMesh) return;

    const halfSize = CUBE_SIZE / 2 * 0.95; // Keep particles well inside
    const positions = particlesMesh.geometry.attributes.position.array;

    // Get the inverse of cube rotation to transform world gravity to local space
    const cubeQuaternion = new THREE.Quaternion().copy(cubeMesh.quaternion);
    const inverseQuaternion = cubeQuaternion.invert();

    // World gravity vector (pointing down in world space)
    const worldGravity = new THREE.Vector3(0, GRAVITY, 0);

    // Transform gravity to cube's local space
    const localGravity = worldGravity.clone().applyQuaternion(inverseQuaternion);

    for (let i = 0; i < PARTICLE_COUNT; i++) {
        const p = particles[i];

        // Safety: reset if any values are invalid
        if (!p || !p.position || !p.velocity ||
            !isFinite(p.position.x) || !isFinite(p.position.y) || !isFinite(p.position.z) ||
            !isFinite(p.velocity.x) || !isFinite(p.velocity.y) || !isFinite(p.velocity.z)) {
            particles[i] = {
                position: new THREE.Vector3(
                    (Math.random() - 0.5) * halfSize,
                    (Math.random() - 0.5) * halfSize,
                    (Math.random() - 0.5) * halfSize
                ),
                velocity: new THREE.Vector3(0, 0, 0)
            };
            continue;
        }

        // Apply gravity in cube's local space
        p.velocity.x += localGravity.x;
        p.velocity.y += localGravity.y;
        p.velocity.z += localGravity.z;

        // Clamp velocity
        const maxVel = 0.03;
        p.velocity.x = Math.max(-maxVel, Math.min(maxVel, p.velocity.x));
        p.velocity.y = Math.max(-maxVel, Math.min(maxVel, p.velocity.y));
        p.velocity.z = Math.max(-maxVel, Math.min(maxVel, p.velocity.z));

        // Apply drag
        p.velocity.x *= 0.98;
        p.velocity.y *= 0.98;
        p.velocity.z *= 0.98;

        // Update position
        p.position.x += p.velocity.x;
        p.position.y += p.velocity.y;
        p.position.z += p.velocity.z;

        // Bounce off walls - check each axis with random scatter
        if (p.position.x > halfSize) {
            p.position.x = halfSize;
            p.velocity.x = -Math.abs(p.velocity.x) * BOUNCE_DAMPING;
            // Add random scatter on bounce
            p.velocity.y += (Math.random() - 0.5) * 0.01;
            p.velocity.z += (Math.random() - 0.5) * 0.01;
        } else if (p.position.x < -halfSize) {
            p.position.x = -halfSize;
            p.velocity.x = Math.abs(p.velocity.x) * BOUNCE_DAMPING;
            p.velocity.y += (Math.random() - 0.5) * 0.01;
            p.velocity.z += (Math.random() - 0.5) * 0.01;
        }

        if (p.position.y > halfSize) {
            p.position.y = halfSize;
            p.velocity.y = -Math.abs(p.velocity.y) * BOUNCE_DAMPING;
            p.velocity.x += (Math.random() - 0.5) * 0.01;
            p.velocity.z += (Math.random() - 0.5) * 0.01;
        } else if (p.position.y < -halfSize) {
            p.position.y = -halfSize;
            p.velocity.y = Math.abs(p.velocity.y) * BOUNCE_DAMPING;
            p.velocity.x += (Math.random() - 0.5) * 0.01;
            p.velocity.z += (Math.random() - 0.5) * 0.01;
        }

        if (p.position.z > halfSize) {
            p.position.z = halfSize;
            p.velocity.z = -Math.abs(p.velocity.z) * BOUNCE_DAMPING;
            p.velocity.x += (Math.random() - 0.5) * 0.01;
            p.velocity.y += (Math.random() - 0.5) * 0.01;
        } else if (p.position.z < -halfSize) {
            p.position.z = -halfSize;
            p.velocity.z = Math.abs(p.velocity.z) * BOUNCE_DAMPING;
            p.velocity.x += (Math.random() - 0.5) * 0.01;
            p.velocity.y += (Math.random() - 0.5) * 0.01;
        }

        // Add random turbulence for chaotic movement
        p.velocity.x += (Math.random() - 0.5) * TURBULENCE;
        p.velocity.y += (Math.random() - 0.5) * TURBULENCE;
        p.velocity.z += (Math.random() - 0.5) * TURBULENCE;

        // Hand interaction - push particles away from hand joints
        for (let h = 0; h < handPositionsLocal.length; h++) {
            const handPos = handPositionsLocal[h];
            if (!handPos) continue;

            const dx = p.position.x - handPos.x;
            const dy = p.position.y - handPos.y;
            const dz = p.position.z - handPos.z;
            const distSq = dx * dx + dy * dy + dz * dz;

            if (distSq < HAND_PUSH_RADIUS * HAND_PUSH_RADIUS && distSq > 0.0001) {
                const dist = Math.sqrt(distSq);
                const force = HAND_PUSH_FORCE * (1 - dist / HAND_PUSH_RADIUS);

                // Push particle away from hand
                p.velocity.x += (dx / dist) * force;
                p.velocity.y += (dy / dist) * force;
                p.velocity.z += (dz / dist) * force;
            }
        }
    }

    // Fluid simulation: cohesion, viscosity, and collision
    const minDist = PARTICLE_RADIUS * 2;
    const interactionRadiusSq = INTERACTION_RADIUS * INTERACTION_RADIUS;

    for (let i = 0; i < PARTICLE_COUNT; i++) {
        const p1 = particles[i];

        for (let j = i + 1; j < PARTICLE_COUNT; j++) {
            const p2 = particles[j];

            // Calculate distance between particles
            const dx = p2.position.x - p1.position.x;
            const dy = p2.position.y - p1.position.y;
            const dz = p2.position.z - p1.position.z;
            const distSq = dx * dx + dy * dy + dz * dz;

            // Only interact within radius
            if (distSq < interactionRadiusSq && distSq > 0.0001) {
                const dist = Math.sqrt(distSq);

                // Normalize direction
                const nx = dx / dist;
                const ny = dy / dist;
                const nz = dz / dist;

                // 1. COHESION: Attract particles towards each other (surface tension)
                if (dist > minDist) {
                    const cohesionForce = COHESION_STRENGTH * (1 - dist / INTERACTION_RADIUS);
                    p1.velocity.x += nx * cohesionForce;
                    p1.velocity.y += ny * cohesionForce;
                    p1.velocity.z += nz * cohesionForce;
                    p2.velocity.x -= nx * cohesionForce;
                    p2.velocity.y -= ny * cohesionForce;
                    p2.velocity.z -= nz * cohesionForce;
                }

                // 2. VISCOSITY: Share velocities (fluid thickness)
                const viscosityFactor = VISCOSITY * (1 - dist / INTERACTION_RADIUS);
                const avgVx = (p1.velocity.x + p2.velocity.x) * 0.5;
                const avgVy = (p1.velocity.y + p2.velocity.y) * 0.5;
                const avgVz = (p1.velocity.z + p2.velocity.z) * 0.5;

                p1.velocity.x += (avgVx - p1.velocity.x) * viscosityFactor;
                p1.velocity.y += (avgVy - p1.velocity.y) * viscosityFactor;
                p1.velocity.z += (avgVz - p1.velocity.z) * viscosityFactor;
                p2.velocity.x += (avgVx - p2.velocity.x) * viscosityFactor;
                p2.velocity.y += (avgVy - p2.velocity.y) * viscosityFactor;
                p2.velocity.z += (avgVz - p2.velocity.z) * viscosityFactor;

                // 3. PRESSURE/COLLISION: Push apart when too close
                if (dist < minDist) {
                    const overlap = minDist - dist;
                    const pushForce = overlap * 0.5;

                    p1.position.x -= nx * pushForce;
                    p1.position.y -= ny * pushForce;
                    p1.position.z -= nz * pushForce;
                    p2.position.x += nx * pushForce;
                    p2.position.y += ny * pushForce;
                    p2.position.z += nz * pushForce;

                    // Velocity response
                    const dvn = (p1.velocity.x - p2.velocity.x) * nx +
                        (p1.velocity.y - p2.velocity.y) * ny +
                        (p1.velocity.z - p2.velocity.z) * nz;

                    if (dvn > 0) {
                        const impulse = dvn * 0.3;
                        p1.velocity.x -= impulse * nx;
                        p1.velocity.y -= impulse * ny;
                        p1.velocity.z -= impulse * nz;
                        p2.velocity.x += impulse * nx;
                        p2.velocity.y += impulse * ny;
                        p2.velocity.z += impulse * nz;
                    }
                }
            }
        }
    }

    // Update buffer positions
    for (let i = 0; i < PARTICLE_COUNT; i++) {
        const p = particles[i];
        positions[i * 3] = p.position.x;
        positions[i * 3 + 1] = p.position.y;
        positions[i * 3 + 2] = p.position.z;
    }

    particlesMesh.geometry.attributes.position.needsUpdate = true;
}

function updateCubeRotation() {
    if (!cubeMesh || handPositions.length < 21) return;

    // Use wrist (0), index finger MCP (5), and pinky MCP (17) to calculate hand orientation
    const wrist = handPositions[0];
    const indexMCP = handPositions[5];
    const pinkyMCP = handPositions[17];

    if (!wrist || !indexMCP || !pinkyMCP) return;

    // --- POSITION: Move cube based on wrist position ---
    // Smooth position update using lerp
    const targetX = wrist.x;
    const targetY = wrist.y;
    const targetZ = wrist.z * 0.5; // Reduce Z movement range

    cubeMesh.position.x += (targetX - cubeMesh.position.x) * 0.15;
    cubeMesh.position.y += (targetY - cubeMesh.position.y) * 0.15;
    cubeMesh.position.z += (targetZ - cubeMesh.position.z) * 0.15;

    // --- ROTATION: Rotate cube based on hand orientation ---
    // Calculate hand plane normal (cross product of two vectors on the hand)
    const v1 = new THREE.Vector3().subVectors(indexMCP, wrist);
    const v2 = new THREE.Vector3().subVectors(pinkyMCP, wrist);
    const normal = new THREE.Vector3().crossVectors(v1, v2).normalize();

    // Calculate hand direction (from wrist to middle finger base)
    const middleMCP = handPositions[9];
    const handDirection = new THREE.Vector3().subVectors(middleMCP, wrist).normalize();

    // Create rotation from hand orientation
    // Map hand tilt to cube rotation
    const rotationX = Math.atan2(normal.y, normal.z) * 2;
    const rotationY = Math.atan2(handDirection.x, handDirection.z) * 2;
    const rotationZ = Math.atan2(v2.y - v1.y, v2.x - v1.x);

    // Smooth rotation using lerp
    cubeMesh.rotation.x += (rotationX - cubeMesh.rotation.x) * 0.1;
    cubeMesh.rotation.y += (rotationY - cubeMesh.rotation.y) * 0.1;
    cubeMesh.rotation.z += (rotationZ - cubeMesh.rotation.z) * 0.1;
}

async function setupMediaPipe() {
    videoElement = document.getElementById('input-video');

    hands = new Hands({
        locateFile: (file) => {
            return `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`;
        }
    });

    hands.setOptions({
        maxNumHands: 1,
        modelComplexity: 1,
        minDetectionConfidence: 0.5,
        minTrackingConfidence: 0.5
    });

    hands.onResults(onResults);

    const camera = new Camera(videoElement, {
        onFrame: async () => {
            await hands.send({ image: videoElement });
        },
        width: VIDEO_WIDTH,
        height: VIDEO_HEIGHT
    });

    camera.start();
}

function onResults(results) {
    document.getElementById('loading').classList.add('hidden');

    if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
        const landmarks = results.multiHandLandmarks[0];
        updateHandVisuals(landmarks);
    } else {
        // Hide hand if not detected
        // handMesh.visible = false; 
        // Or maybe just keep it at last known position? Let's hide for now.
        // Actually, better to just not update positions to avoid flickering, or fade out.
    }
}

function updateHandVisuals(landmarks) {
    handMesh.visible = true;

    // 1. Update Joints
    // MediaPipe coordinates: x, y (0-1), z (approx meters, relative to wrist)
    // We need to map 0-1 to our 3D world space.
    // Let's center 0.5, 0.5 at 0,0

    const scale = 5; // Scale up to fit scene
    const positions = [];

    landmarks.forEach((lm, i) => {
        // Invert X because MediaPipe is mirrored? Or ThreeJS camera?
        // Usually MP x is 0 left, 1 right.
        // Screen coords: x right, y down.
        // 3D coords: x right, y up.

        const x = (0.5 - lm.x) * scale;
        const y = (0.5 - lm.y) * scale * (VIDEO_HEIGHT / VIDEO_WIDTH); // Aspect ratio correction
        // z is usually small, we might need to amplify it for 3D effect
        const z = -lm.z * scale * 2;

        const vector = new THREE.Vector3(x, y, z);
        positions.push(vector);

        if (jointMeshes[i]) {
            jointMeshes[i].position.copy(vector);
        }
    });

    // 2. Update Bones
    // We need to know which joints connect to which.
    const connections = [
        [0, 1], [1, 2], [2, 3], [3, 4], // Thumb
        [0, 5], [5, 6], [6, 7], [7, 8], // Index
        [0, 9], [9, 10], [10, 11], [11, 12], // Middle
        [0, 13], [13, 14], [14, 15], [15, 16], // Ring
        [0, 17], [17, 18], [18, 19], [19, 20], // Pinky
        [5, 9], [9, 13], [13, 17] // Palm
    ];

    connections.forEach((pair, i) => {
        if (boneMeshes[i]) {
            const start = positions[pair[0]];
            const end = positions[pair[1]];

            // Position at midpoint
            boneMeshes[i].position.copy(start).add(end).multiplyScalar(0.5);

            // Orient to look at end
            boneMeshes[i].lookAt(end);

            // Rotate 90 deg because cylinder is y-up
            boneMeshes[i].rotateX(Math.PI / 2);

            // Scale length
            const distance = start.distanceTo(end);
            boneMeshes[i].scale.set(1, distance, 1); // Cylinder height is 1 initially
            boneMeshes[i].visible = true;
        }
    });

    // 3. Store hand positions for cube rotation
    handPositions = positions;

    // 4. Update cube rotation based on hand orientation
    updateCubeRotation();
}

function onWindowResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
}

function animate() {
    requestAnimationFrame(animate);
    updateParticles(); // Update particle physics
    renderer.render(scene, camera);
}

init();
