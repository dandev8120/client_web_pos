import React, { Suspense } from 'react';
import { DataSectionSkeleton } from '@/components/feedback/DataSectionSkeleton';

type SkeletonComponent = React.ComponentType;

export const withSkeleton = <P extends object>(
  Component: React.ComponentType<P>,
  SkeletonComponent: SkeletonComponent = DataSectionSkeleton,
) => {
  return function WithSkeleton(props: P) {
    return (
      <Suspense fallback={<SkeletonComponent />}>
        <Component {...props} />
      </Suspense>
    );
  };
};
