/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest;

import dal.Laboratoire;
import java.util.List;
import javax.ejb.EJB;
import javax.ws.rs.Consumes;
import javax.ws.rs.DELETE;
import javax.ws.rs.GET;
import javax.ws.rs.POST;
import javax.ws.rs.Path;
import javax.ws.rs.PathParam;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.Response;
import rest.query.repo.ProduitQueryRepo;
import rest.repo.LaboratoireRepo;
import rest.repo.ResultatEnregistrement;

/**
 *
 * @author koben
 */
@Path("v1/laboratoireproduits")
@Produces("application/json")
@Consumes("application/json")
public class LaboratoireRessource {

    @EJB
    private ProduitQueryRepo produitQueryRepo;
    @EJB
    private LaboratoireRepo repo;

    @GET
    public Response findAllGammeProduit(@QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit,
            @QueryParam(value = "query") String query) {
        List<Laboratoire> data = produitQueryRepo.findAllLaboratoire(query, start, limit, false);
        return Response.ok().entity(ResultFactory.getSuccessResult(data, produitQueryRepo.countLaboratoire(query)))
                .build();
    }

    @POST
    public Response save(Laboratoire obj) {

        /* defaut du 09/12 : « succes » sans rien ecrire quand « id » manquait ; refus explique (vide, deja pris) */
        ResultatEnregistrement r = repo.enregistrer(obj);
        if (r.isSucces()) {
            return Response.ok().entity(ResultFactory.getSuccessResultMsg()).build();
        }
        return Response.ok().entity(ResultFactory.getFailResult(r.getMessage())).build();
    }

    @DELETE
    @Path("{id}")
    public Response remove(@PathParam("id") String id) {

        /* 09/12 : une ligne rattachee a des produits provoquait une erreur 500 ; refus explique desormais */
        ResultatEnregistrement r = repo.retirer(id);
        if (r.isSucces()) {
            return Response.ok().entity(ResultFactory.getSuccessResultMsg()).build();
        }
        return Response.ok().entity(ResultFactory.getFailResult(r.getMessage())).build();
    }
}
