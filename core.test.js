import test from 'node:test';
import assert from 'node:assert/strict';
import { filterAndSortBookmarks, normalizeUrl, getDomain } from './src/core.js';
const data=[
 {id:'1',title:'Python pour la data',url:'https://docs.python.org',description:'Documentation',category:'Documentation',tags:['python','data'],is_favorite:true,created_at:'2026-01-03T00:00:00Z'},
 {id:'2',title:'Cours de machine learning',url:'https://coursera.org/ml',description:'Formation',category:'Cours & Formation',tags:['ia'],is_favorite:false,created_at:'2026-01-01T00:00:00Z'},
 {id:'3',title:'Article sur Python',url:'https://example.com',description:'Tutoriel pratique',category:'Articles',tags:['python'],is_favorite:false,created_at:'2026-01-02T00:00:00Z'}
];
test('normalise une URL sans protocole',()=>assert.equal(normalizeUrl('example.com'),'https://example.com/'));
test('refuse les protocoles non HTTP',()=>assert.throws(()=>normalizeUrl('javascript:alert(1)')));
test('recherche dans titre, description, URL et tags',()=>assert.deepEqual(filterAndSortBookmarks(data,{query:'python'}).map(x=>x.id),['1','3']));
test('filtre catégorie et favoris',()=>assert.deepEqual(filterAndSortBookmarks(data,{category:'Documentation',favoritesOnly:true}).map(x=>x.id),['1']));
test('filtre par tag',()=>assert.deepEqual(filterAndSortBookmarks(data,{tag:'ia'}).map(x=>x.id),['2']));
test('tri par date et titre',()=>{assert.deepEqual(filterAndSortBookmarks(data,{sort:'newest'}).map(x=>x.id),['1','3','2']);assert.deepEqual(filterAndSortBookmarks(data,{sort:'title-asc'}).map(x=>x.id),['3','2','1']);});
test('extrait le domaine sans www',()=>assert.equal(getDomain('https://www.example.com/a'),'example.com'));
