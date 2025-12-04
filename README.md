# Fluid Particle Hand Interaction

A 3D interactive experiment combining **MediaPipe Hands** for real-time hand tracking and **Three.js** for fluid particle simulation.

## Overview

This project visualizes a particle system contained within a transparent cube. The particles exhibit fluid-like behaviors such as cohesion, viscosity, and pressure. Users can interact with the simulation using their hands via a webcam:
- **Cube Rotation**: The cube rotates and tilts based on your hand's orientation.
- **Particle Interaction**: Your hand joints repel particles, creating dynamic disturbances in the fluid.

## Features

- **Real-time Hand Tracking**: Uses MediaPipe Hands to detect 21 hand landmarks.
- **3D Particle Physics**: Custom physics engine simulating gravity, bounce, cohesion, viscosity, and turbulence.
- **Interactive Control**: 
  - Move your hand to rotate the container.
  - "Touch" the particles to push them around.
- **Visuals**: 
  - Transparent glowing cube container.
  - Color-graded particles.
  - Visualized hand skeleton (joints and bones).

## Tech Stack

- [Three.js](https://threejs.org/) - 3D Graphics
- [MediaPipe Hands](https://developers.google.com/mediapipe/solutions/vision/hand_landmarker) - Hand Tracking
- [Vite](https://vitejs.dev/) - Build Tool

## Getting Started

### Prerequisites

- Node.js installed on your machine.

### Installation

1. Clone the repository:
   ```bash
   git clone https://github.com/parisxmas/mediapipe-fluid-threejs.git
   cd mediapipe-fluid-threejs
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Start the development server:
   ```bash
   npm run dev
   ```

4. Open your browser and navigate to the URL shown in the terminal (usually `http://localhost:5173`). Allow camera access when prompted.

## Controls

- **Show Hand**: Place your hand in front of the camera to see the skeleton and control the cube.
- **Rotate**: Tilt your hand to rotate the cube.
- **Push**: Move your hand close to particles to push them.

## License

ISC
