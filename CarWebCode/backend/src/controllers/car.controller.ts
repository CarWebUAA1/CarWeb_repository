import type { Request, Response } from "express";
import { matchedData } from "express-validator";
import * as cars from "../services/car.service.js";

// Public catalog (US-03, US-04, US-05): GET /cars?page=1&search=&brand=&model=  and  GET /cars/:id
export const listCatalog = async (req: Request, res: Response) => {
  const { page = 1, ...filters } = matchedData(req);
  res.json(await cars.listCatalog(page, filters));
};
export const getCatalogCar = async (req: Request, res: Response) => {
  res.json(await cars.getCatalogCar(matchedData(req)["id"]));
};

// Inventory (managers): register, edit, change the price and remove cars.
export const listInventory = async (req: Request, res: Response) => {
  res.json(await cars.listInventory(matchedData(req)["includeOutOfStock"] === true));
};
export const createCar = async (req: Request, res: Response) => {
  const carId = await cars.createCar(matchedData(req));
  res.status(201).json({ message: "car has been created", carId });
};
export const updateCar = async (req: Request, res: Response) => {
  const { id, ...car } = matchedData(req);
  await cars.updateCar(id, car);
  res.json({ message: "car has been updated" });
};
export const updatePrice = async (req: Request, res: Response) => {
  const { id, salePrice, confirmLowerSalePrice } = matchedData(req);
  await cars.updateSalePrice(id, salePrice, confirmLowerSalePrice === true);
  res.json({ message: "sale price has been updated", salePrice });
};
export const deleteCar = async (req: Request, res: Response) => {
  await cars.deleteCar(matchedData(req)["id"]);
  res.json({ message: "car has been deleted" });
};
