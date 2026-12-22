/**
 * Kinship engine: who two people are to each other, in words and in numbers.
 *
 *   buildKinshipGraph(records)            in-memory links between people
 *   createKinshipFinder(graph, egoId)     closest routes from one person
 *   routeNames / describeKinship          those routes in ar, en or vi
 *   kinshipName(steps, localization)      name one path
 *   createKinshipCalculator(parents)      φ, F and r
 *   findRelatedCouples(graph)             marriages between relatives
 *
 * Pure functions over plain records: no React, DOM or database, so the web app
 * and the mobile app share it.
 */
export { buildKinshipGraph, parentsOf } from './graph.js';
export { createKinshipFinder, describeKinship, findKinshipRoutes, routeNames } from './routes.js';
export { joinKinshipNames, kinshipName } from './names.js';
export { createKinshipCalculator } from './coefficients.js';
export { findRelatedCouples } from './relatedCouples.js';
export { childLinkNature, siblingKindFromParents } from './steps.js';
