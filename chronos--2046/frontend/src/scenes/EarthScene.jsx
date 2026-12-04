
import {
    Component,
    Suspense,
    useRef
} from 'react';

import {
    Canvas,
    useFrame
} from '@react-three/fiber';

import {
    OrbitControls,
    useTexture
} from '@react-three/drei';

import { useReducedMotion } from 'framer-motion';


const fragments = [
    [1.1, 0.8, 0.6],
    [-0.9, 0.6, 1.0],
    [0.4, -0.8, 1.15],
    [-1.2, -0.5, -0.7],
    [0.8, 0.9, -0.85],
    [0.1, -0.3, -1.45]
];


class EarthErrorBoundary extends Component {

    state = {
        failed: false
    };

    static getDerivedStateFromError() {
        return {
            failed: true
        };
    }

    render() {

        if (this.state.failed) {

            return (
                <div className="earth-fallback">
                    <span>La Terre</span>
                    <strong>2026</strong>
                    <small>Mémoires de l'humanité</small>
                </div>
            );

        }

        return this.props.children;

    }

}


function MemoryFragment({ position, reducedMotion }) {

    const fragmentRef = useRef(null);

    useFrame((_, delta) => {

        if (!fragmentRef.current) return;

        const scale = fragmentRef.current.scale.x;

        const next = reducedMotion
            ? 1
            : scale + (1 - scale) *
                Math.min(delta * 4, 1);

        fragmentRef.current.scale.setScalar(next);

    });

    return (

        <group
            ref={fragmentRef}
            position={position}
            scale={reducedMotion ? 1 : 0.01}
        >

            <mesh>

                <sphereGeometry
                    args={[0.045, 16, 16]}
                />

                <meshStandardMaterial
                    color="#f5deb0"
                    emissive="#e9bd69"
                    emissiveIntensity={1.5}
                />

            </mesh>

            <mesh>

                <sphereGeometry
                    args={[0.09, 16, 16]}
                />

                <meshBasicMaterial
                    color="#e9bd69"
                    transparent
                    opacity={0.16}
                    depthWrite={false}
                />

            </mesh>

        </group>

    );

}


function Planet({ reducedMotion, progress }) {

    const earthRef = useRef(null);

    const texture = useTexture(
        `${import.meta.env.BASE_URL}textures/earth.jpg`
    );

    useFrame((_, delta) => {

        if (!earthRef.current || reducedMotion) return;

        earthRef.current.rotation.y += delta * 0.15;

    });

    return (

        <group rotation={[0, 0, 0.23]}>

            <group ref={earthRef}>

                <mesh>

                    <sphereGeometry
                        args={[1.45, 64, 64]}
                    />

                    <meshStandardMaterial
                        map={texture}
                        map-colorSpace="srgb"
                        roughness={0.9}
                        metalness={0}
                    />

                </mesh>

                {fragments.slice(0, progress).map(
                    (position, index) => (

                        <MemoryFragment
                            key={index}
                            position={position}
                            reducedMotion={reducedMotion}
                        />

                    )
                )}

            </group>

        </group>

    );

}


export default function EarthScene({ progress = 0 }) {

    const reducedMotion = useReducedMotion();

    return (

        <div className="earth-exhibit">

            <EarthErrorBoundary>

                <Canvas

                    camera={{
                        position: [0, 0, 4.8],
                        fov: 42
                    }}

                    dpr={[1, 1.5]}

                    gl={{
                        antialias: true,
                        alpha: true
                    }}

                    frameloop={
                        reducedMotion
                            ? 'demand'
                            : 'always'
                    }

                    fallback={
                        <div className="earth-fallback">
                            La Terre — 2026
                        </div>
                    }

                >

                    <ambientLight intensity={1.25} />

                    <directionalLight
                        position={[5, 3, 4]}
                        intensity={2}
                    />

                    <directionalLight
                        position={[-4, -2, -3]}
                        intensity={0.3}
                        color="#8ca9d4"
                    />

                    <Suspense fallback={null}>

                        <Planet
                            reducedMotion={reducedMotion}
                            progress={progress}
                        />

                    </Suspense>

                    <OrbitControls
                        enableZoom={false}
                        enablePan={false}
                        enableDamping={!reducedMotion}
                        rotateSpeed={0.5}
                    />

                </Canvas>

            </EarthErrorBoundary>

        </div>

    );

}
