/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest.service;

import commonTasks.dto.SalesParams;
import dal.TUser;
import javax.ejb.Local;
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.v2.dto.DeconditionnementParamsDTO;

/**
 *
 * @author Kobena
 */
@Local
public interface DeconditionService {

    JSONObject deconditionnementVente(SalesParams params) throws JSONException;

    /**
     * Deconditionnement de boites en detail, sur l'emplacement de l'utilisateur. Refus en clair
     * ({@code DeconditionnementRefuse}) ; avec une cle deja connue, rend l'operation enregistree sans rien ecrire.
     */
    JSONObject deconditionner(DeconditionnementParamsDTO paramsDTO, TUser user) throws Exception;

    /** Deconditionnement deja fait avec cette cle, relu en base ; null s'il n'existe pas. */
    JSONObject operation(String cle);
}
