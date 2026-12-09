"""Regenerate assets/molecules.js (3D coordinates for the hero molecule viewer).

Needs RDKit and NumPy:  pip install rdkit numpy
Run from the repository root:  python tools/make_molecules.py
To show a different molecule, change or add an entry in MOLECULES and add a button for it in index.html.
"""
import json
import numpy as np
from rdkit import Chem
from rdkit.Chem import AllChem

MOLECULES = [
    # key,       display name,     SMILES,                 formula
    ("geraniol", "Geraniol",       "CC(C)=CCC/C(C)=C/CO",  "C10H18O"),
    ("acetophenone", "Acetophenone", "CC(=O)c1ccccc1",      "C8H8O"),
]

out = {}
for key, name, smiles, formula in MOLECULES:
    mol = Chem.AddHs(Chem.MolFromSmiles(smiles))
    AllChem.EmbedMolecule(mol, randomSeed=7)
    AllChem.MMFFOptimizeMolecule(mol)
    Chem.Kekulize(mol, clearAromaticFlags=True)

    conf = mol.GetConformer()
    P = np.array([list(conf.GetAtomPosition(i)) for i in range(mol.GetNumAtoms())])
    P -= P.mean(axis=0)
    # rotate so the longest axis of the molecule lies along x (looks best on screen)
    _, vecs = np.linalg.eigh(np.cov(P.T))
    P = P @ vecs[:, ::-1]

    atoms = [[a.GetSymbol(), *[round(float(v), 3) for v in P[i]]] for i, a in enumerate(mol.GetAtoms())]
    bonds = [[b.GetBeginAtomIdx(), b.GetEndAtomIdx(), int(b.GetBondTypeAsDouble())] for b in mol.GetBonds()]
    out[key] = {"name": name, "formula": formula, "atoms": atoms, "bonds": bonds}

with open("assets/molecules.js", "w") as f:
    f.write("/* 3D coordinates in angstroms, generated with RDKit (ETKDG + MMFF94) and aligned to principal axes.\n"
            "   atoms: [element, x, y, z]; bonds: [atomA, atomB, order]. Regenerate with tools/make_molecules.py */\n")
    f.write("window.MOLECULES = " + json.dumps(out, separators=(",", ":")) + ";\n")
print("wrote assets/molecules.js")
