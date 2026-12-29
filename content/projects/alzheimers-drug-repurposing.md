---
title: Finding new uses for existing drugs in Alzheimer's disease
description: A graph neural network that ranks existing drugs as candidates for Alzheimer's disease.
date: 2025-09-01
publish: true
cssclasses: [undated]
---

*Independent research for the Arizona Science and Engineering Fair (AzSEF)*

A drug that is already approved for one disease may help with another. I built a model that looks for such drugs for Alzheimer's disease, by learning from a network of different kinds of linked items.

## How it works

The model is a three-layer heterogeneous graph neural network (HeteroGCN), written in Python. In five-fold cross-validation it reached an AUC of 0.8393, where 0.5 is guessing and 1 is perfect.

Some of its top candidates were already in clinical trials or linked to cognitive disease in the literature. That is encouraging, but it doesn't show that any of them works as a treatment.
